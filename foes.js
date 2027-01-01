import * as T from 'three'
import {terrain} from './desert.js'
import {warn,blastRadius,band,gripRadius} from './enemies.mjs'
import {boltWarning,boltRadius,boltFlash} from './chaos.mjs'
import {createTown} from './town.js'
import {createHarvester} from './harvester.js'
import {createThopter} from './thopter.js'
import {createRival} from './rival.js'
import {createRocket,createRing,createShadow,createBurst,createThumper,createPod,createBolt} from './models.js'

// The shader raises the ground beyond 78 m into a hazy horizon. Repeat that
// here so a distant foe stays on the sand it is drawn with.
const fract=x=>x-Math.floor(x)
function hash(x,y){
 let a=fract(x*.1031),b=fract(y*.1031),c=a
 const d=a*(b+33.33)+b*(c+33.33)+c*(a+33.33)
 a+=d;b+=d;c+=d
 return fract((a+b)*c)
}
function noise(x,y){
 const i=Math.floor(x),j=Math.floor(y)
 let u=x-i,v=y-j
 u*=u*(3-2*u);v*=v*(3-2*v)
 return (hash(i,j)*(1-u)+hash(i+1,j)*u)*(1-v)+(hash(i,j+1)*(1-u)+hash(i+1,j+1)*u)*v
}
export function swell(x,z,ride){
 const far=T.MathUtils.smoothstep(Math.hypot(x-ride.x,z-ride.z),78,179)
 return far&&far*(4+7*noise(x*.017,z*.017)+3*noise(x*.042,z*.042))
}

// A foe standing ahead of a worm at the start, to try a model with.
const still=foe=>({kind:'harvester',x:0,y:3,z:30,heading:1,pitch:0,roll:0,age:1,wrecked:0,...foe})

// A stage draws one level. It gets {scene,kit,burst} and returns
//  reset(), which hides everything
//  update(encounter,ride,dt), which places the models relative to the worm
//  sample, an encounter that shows every model at once, for warm()
//  prepare(), optional, which builds slow geometry
//  event({type,x,y,z}), optional, for each thing the mission emits
// Build every model up front so its shaders compile while loading.
function spiceStage({scene,kit,burst}){
 // Two under way, two wrecks and room for a replacement.
 const slots=Array.from({length:5},()=>{
  const body=createHarvester(kit) // It casts a shadow of its own
  scene.add(body.object)
  return {body,foe:null}
 })
 const reset=()=>{for(const s of slots){s.foe=null;s.body.object.visible=false}}
 const dust={rise:1.2,score:1.15}
 const sample={foes:slots.map((_,i)=>still({x:i*12-24,speed:1,buried:0}))}
 return {reset,sample,event({type,x,z}){
  if(dust[type])burst(x,z,dust[type])
 },update(encounter,ride,dt){
  for(const s of slots)if(s.foe&&!encounter.foes.includes(s.foe)){
   s.foe=null;s.body.object.visible=false
  }
  for(const foe of encounter.foes){
   const s=slots.find(s=>s.foe===foe)||slots.find(s=>!s.foe)
   if(!s)continue
   s.foe=foe
   s.body.object.visible=true
   const x=foe.x-ride.x,z=foe.z-ride.z,far=swell(foe.x,foe.z,ride)
   s.body.update({
    x,y:foe.y+far-6.5*foe.buried,z,heading:foe.heading,pitch:foe.pitch,roll:foe.roll,
    time:foe.age,speed:foe.speed,wrecked:foe.wrecked
   },dt)
  }
 }}
}
// Models for one kind of foe, each kept in its slot while the foe lasts.
function pool(scene,count,make){
 const slots=Array.from({length:count},()=>{
  const parts=make()
  for(const part of Object.values(parts))scene.add(part.object)
  return {parts,foe:null}
 })
 const hide=s=>{
  s.foe=null
  for(const part of Object.values(s.parts))part.object.visible=false
 }
 return {reset(){slots.forEach(hide)},update(foes,draw){
  for(const s of slots)if(s.foe&&!foes.includes(s.foe))hide(s)
  for(const foe of foes){
   const s=slots.find(s=>s.foe===foe)||slots.find(s=>!s.foe)
   if(!s)continue
   s.foe=foe;draw(s.parts,foe)
  }
 }}
}
function huntedStage({scene,kit,burst}){
 // The craft in the air and the last wreck.
 const crafts=pool(scene,2,()=>({body:createThopter(kit),shadow:createShadow(kit,{width:11,length:9})}))
 // Up to two strikes at once. Each has a danger ring, a ring closing in on
 // the blast as a countdown, and the rocket.
 const strikes=pool(scene,2,()=>({
  ring:createRing(kit,{color:[1,.3,.08]}),count:createRing(kit,{color:[1,.78,.45]}),rocket:createRocket(kit)
 }))
 const reset=()=>{crafts.reset();strikes.reset()}
 const dust={blast:1.2,crash:1.25}
 const strike={kind:'strike',state:'aiming',t:1,warning:2,left:1,fuse:2,alpha:1,rocket:{x:0,y:8,z:30,dx:0,dy:-1,dz:1,time:.3}}
 const sample={foes:[-9,9].flatMap(x=>[still({kind:'thopter',x,y:9,flap:1}),still({...strike,x})])}
 return {reset,sample,event({type,x,z}){
  if(dust[type])burst(x,z,dust[type])
 },update(encounter,ride,dt){
  crafts.update(encounter.foes.filter(foe=>foe.kind==='thopter'),({body,shadow},foe)=>{
   const x=foe.x-ride.x,z=foe.z-ride.z,height=foe.y-terrain(foe.x,foe.z)
   body.object.visible=shadow.object.visible=true
   body.update({
    x,y:foe.y,z,heading:foe.heading,pitch:foe.pitch,roll:foe.roll,time:foe.age,flap:foe.flap,wrecked:foe.wrecked
   },dt)
   // Darker as it comes low, which helps to judge the jump.
   shadow.update({x,z,heading:foe.heading,alpha:.6*(1-T.MathUtils.smoothstep(height,2,16))},dt)
  })
  strikes.update(encounter.foes.filter(foe=>foe.kind==='strike'),({ring,count,rocket},foe)=>{
   const x=foe.x-ride.x,z=foe.z-ride.z,aiming=foe.state==='aiming'
   ring.object.visible=true
   ring.update({x,z,radius:blastRadius,width:1.7,progress:aiming?foe.t/foe.warning:1,alpha:.95*foe.alpha},dt)
   count.object.visible=foe.state!=='fading'
   count.update({x,z,radius:Math.max(.4,blastRadius*foe.left/foe.fuse),width:1.1,progress:1,alpha:.85*foe.alpha},dt)
   rocket.object.visible=!!foe.rocket
   if(foe.rocket){
    const {x:rx,y,z:rz,dx,dy,dz,time}=foe.rocket
    rocket.update({x:rx-ride.x,y,z:rz-ride.z,dx,dy,dz,time},dt)
   }
  })
 }}
}
function rivalStage({scene,kit,burst}){
 // It draws its own shadow and the sand it pushes aside.
 const body=createRival(kit),spine=new Float32Array(160)
 // The shockwave is a crest of dust with a bright leading edge.
 const waves=pool(scene,1,()=>({front:createRing(kit,{color:[1,.5,.16]}),dust:createRing(kit,{color:[.96,.8,.56]})}))
 scene.add(body.object)
 const reset=()=>{body.object.visible=false;waves.reset()}
 const dust={rear:1.6,turn:1.1,slam:1.5,score:.7,throe:1.1,fall:1.8}
 const line=Float64Array.from({length:160},(_,i)=>[i/4-20,3,30,0][i%4])
 const sample={rival:{visible:true,spine:line,age:1,hit:0},foes:[{kind:'shock',x:0,z:30,radius:10,alpha:1}]}
 return {reset,sample,prepare:body.prepare,event({type,x,z}){
  // Sand only. There is nothing on a worm to break off.
  if(dust[type])burst(x,z,dust[type],false)
 },update({rival,foes},ride,dt){
  if(rival.visible){
   for(let i=0;i<spine.length;i+=4){
    const x=rival.spine[i],z=rival.spine[i+2]
    spine[i]=x-ride.x;spine[i+1]=rival.spine[i+1]+swell(x,z,ride);spine[i+2]=z-ride.z;spine[i+3]=rival.spine[i+3]
   }
   body.update({spine,time:rival.age,alpha:1,bandFrom:band.from,bandTo:band.to,hit:rival.hit})
  }else body.object.visible=false
  waves.update(foes.filter(foe=>foe.kind==='shock'),({front,dust},foe)=>{
   const x=foe.x-ride.x,z=foe.z-ride.z
   front.object.visible=dust.object.visible=true
   front.update({x,z,radius:foe.radius,width:2.6,progress:1,alpha:.95*foe.alpha},dt)
   dust.update({x,z,radius:Math.max(0,foe.radius-3),width:5,progress:1,alpha:.55*foe.alpha},dt)
  })
 }}
}
function thumperStage({scene,kit,burst}){
 // The one calling and the one before it, still sinking. Each blow sends a
 // ring out over the sand.
 const thumpers=pool(scene,2,()=>({body:createThumper(kit),ring:createRing(kit,{color:[1,.66,.26]})}))
 const dust={rise:1,score:1.3,miss:.8,thump:.42}
 const sample={foes:[still({kind:'thumper',beat:.5,buried:0,spent:0})]}
 return {reset:thumpers.reset,sample,event({type,x,z}){
  if(dust[type])burst(x,z,dust[type],type==='score')
 },update(encounter,ride,dt){
  thumpers.update(encounter.foes,({body,ring},foe)=>{
   const x=foe.x-ride.x,z=foe.z-ride.z
   body.object.visible=ring.object.visible=true
   body.update({x,y:foe.y+swell(foe.x,foe.z,ride),z,heading:foe.heading,beat:foe.beat,buried:foe.buried,spent:foe.spent},dt)
   ring.update({x,z,radius:1.5+15*foe.beat,width:1.5,progress:1,alpha:.8*(1-foe.beat)*(1-foe.buried)*(1-foe.spent)},dt)
  })
 }}
}
function guildStage({scene,kit,burst}){
 // Two caskets at most. Under each, its shadow and the reach of its hold,
 // which closes round as it takes the worm.
 const pods=pool(scene,2,()=>({
  body:createPod(kit),shadow:createShadow(kit,{width:5,length:5}),
  reach:createRing(kit,{color:[1,.62,.25]}),hold:createRing(kit,{color:[1,.26,.06]})
 }))
 const dust={hurt:1.3}
 const sample={foes:[-8,8].map(x=>still({kind:'pod',x,y:9,grip:.5,state:'hunting'}))}
 return {reset:pods.reset,sample,event({type,x,z}){
  if(dust[type])burst(x,z,dust[type],false)
 },update(encounter,ride,dt){
  pods.update(encounter.foes,({body,shadow,reach,hold},foe)=>{
   const x=foe.x-ride.x,z=foe.z-ride.z,height=foe.y-terrain(foe.x,foe.z)
   const low=1-T.MathUtils.smoothstep(height,10,24),hunting=foe.state==='hunting'?low:0
   for(const part of [body,shadow,reach,hold])part.object.visible=true
   body.update({x,y:foe.y+swell(foe.x,foe.z,ride),z,heading:foe.heading,roll:foe.roll,grip:foe.grip,time:foe.age+foe.id*2.3},dt)
   shadow.update({x,z,heading:foe.heading,alpha:.55*low},dt)
   reach.update({x,z,radius:gripRadius,width:.7,progress:1,alpha:.5*hunting},dt)
   hold.update({x,z,radius:gripRadius,width:1.6,progress:foe.grip,alpha:.95*hunting*Math.min(1,foe.grip*6)},dt)
  })
 }}
}
// One entry per level, by level id.
function cityStage({scene,kit,burst}){
 const town=createTown(kit)
 scene.add(town.object)
 // Where to park, where to fill up, and the ring a patrol car closes.
 const marks=pool(scene,2,()=>({ring:createRing(kit,{color:[.55,.82,1]}),hold:createRing(kit,{color:[1,.86,.45]})}))
 const grips=pool(scene,3,()=>({ring:createRing(kit,{color:[1,.22,.16]})}))
 const reset=()=>{town.object.visible=false;marks.reset();grips.reset()}
 const sample={
  blocks:[{x:0,z:40,w:20,d:20,h:20,seed:.4,kind:0}],pumps:[{x:0,z:30,stock:1}],
  signals:[{x:5,z:30,heading:0,state:2}],cars:[{x:3,z:30,heading:0,flat:0,paint:.3,patrol:true,hold:.5}],
  stop:{x:0,z:30,hold:.3,visible:true},shop:{x:0,z:30,fill:.5,visible:true}
 }
 const dust={crush:.9,crash:1.5,score:.8}
 return {reset,sample,event({type,x,z}){
  if(dust[type])burst(x,z,dust[type],type!=='score')
 },update(city,ride,dt){
  town.object.visible=true
  town.update(city,ride)
  marks.update([city.stop,city.shop].filter(mark=>mark.visible),({ring,hold},mark)=>{
   const x=mark.x-ride.x,z=mark.z-ride.z,pump=mark===city.shop
   ring.object.visible=hold.object.visible=true
   ring.update({x,z,radius:pump?14:13,width:1.1,progress:1,alpha:pump?.55:.9},dt)
   hold.update({x,z,radius:pump?12:11,width:1.6,progress:pump?mark.fill:Math.min(1,mark.hold/.6),alpha:.9},dt)
  })
  grips.update(city.cars.filter(car=>car.patrol&&car.hold>0),({ring},car)=>{
   ring.object.visible=true
   ring.update({x:car.x-ride.x,z:car.z-ride.z,radius:6,width:1.4,progress:car.hold,alpha:.95},dt)
  })
 }}
}
const stages={spice:spiceStage,hunted:huntedStage,rival:rivalStage,thumper:thumperStage,guild:guildStage,city:cityStage}

export function createFoes(scene,kit){
 const bursts=Array.from({length:6},()=>createBurst(kit))
 for(const b of bursts)scene.add(b.object)
 let next=0
 const burst=(x,z,scale,wreckage)=>bursts[next++%bursts.length].fire(x,terrain(x,z),z,scale,wreckage)
 const built=Object.fromEntries(Object.entries(stages).map(([id,build])=>[id,build({scene,kit,burst})]))
 // The deep desert runs several levels at once, each drawn by its own stage.
 const shown=new Set()
 built.deep={reset(){shown.clear()},sample:{acts:[]},update(encounter,ride,dt){
  const now=new Set(encounter.acts.map(act=>act.id))
  for(const id of shown)if(!now.has(id))built[id].reset()
  shown.clear()
  for(const act of encounter.acts){
   shown.add(act.id)
   built[act.id].update(act.encounter,ride,dt)
  }
 }}
 // What the desert does by itself: lightning, each stroke with a ring that
 // closes as it comes, and the ring a patch of drum sand sends out.
 const strokes=pool(scene,3,()=>({
  ring:createRing(kit,{color:[.7,.8,1]}),count:createRing(kit,{color:[.95,.97,1]}),bolt:createBolt(kit)
 }))
 const thud=createRing(kit,{color:[.98,.86,.6]})
 scene.add(thud.object)
 const none={rival:{visible:false},foes:[]}
 function reset(){
  for(const stage of Object.values(built))stage.reset()
  for(const b of bursts)b.object.visible=false
  strokes.reset();thud.object.visible=false
 }
 reset()
 return {reset,
  // Slow geometry, built while loading and once the shaders are compiling.
  prepare(){for(const stage of Object.values(built))stage.prepare?.()},
  // Draw everything once behind the loading screen. Drivers put off work until
  // the first real draw, which would stall the game when a level starts.
  warm(ride,draw){
   for(const stage of Object.values(built))stage.update(stage.sample,ride,.1)
   strokes.update([{x:0,z:30,y:3,left:.5,seed:.5}],({ring,count,bolt},stroke)=>{
    for(const part of [ring,count,bolt])part.object.visible=true
    ring.update({x:0,z:30,radius:5,width:1,progress:1,alpha:1},.1);count.update({x:0,z:30,radius:3,width:1,progress:1,alpha:1},.1)
    bolt.update({x:0,y:3,z:30,flash:1,seed:.5},.1)
   })
   thud.object.visible=true;thud.update({x:0,z:30,radius:9,width:2,progress:1,alpha:1},.1)
   for(const b of bursts){b.fire(0,3,30,1);b.update({ox:0,oz:0,time:0},.2)}
   draw();reset()
  },
  event(mission,event){built[event.stage??mission.level.id].event?.(event)},
  burst,
  // Lightning and drum sand anywhere, and a wild worm where no level needs
  // the rival's body.
  world(chaos,ride,dt,free){
   strokes.update(chaos?chaos.bolts:[],({ring,count,bolt},stroke)=>{
    const x=stroke.x-ride.x,z=stroke.z-ride.z,coming=stroke.left>0
    ring.object.visible=count.object.visible=coming
    ring.update({x,z,radius:boltRadius,width:1.2,progress:1,alpha:.9},dt)
    count.update({x,z,radius:Math.max(.4,boltRadius*stroke.left/boltWarning),width:.9,progress:1,alpha:.9},dt)
    bolt.object.visible=!coming
    bolt.update({x,y:stroke.y+swell(stroke.x,stroke.z,ride),z,flash:Math.max(0,1+stroke.left/boltFlash),seed:stroke.seed},dt)
   })
   const boom=chaos?.boom
   thud.object.visible=!!boom
   if(boom)thud.update({x:boom.x-ride.x,z:boom.z-ride.z,radius:4+34*boom.age,width:3,progress:1,alpha:.8*(1-boom.age/1.4)},dt)
   if(free)built.rival.update(chaos?.wild.visible?{rival:chaos.wild,foes:[]}:none,ride,dt)
  },
  // Draws the mission and returns the targets for the HUD, relative to the worm.
  update(mission,ride,dt){
   for(const b of bursts)if(b.object.visible)b.update({ox:ride.x,oz:ride.z,time:ride.time},dt)
   if(!mission)return []
   built[mission.level.id].update(mission.encounter,ride,dt)
   return mission.encounter.foes.filter(foe=>foe.marked).map(foe=>({
    x:foe.x-ride.x,y:foe.y+foe.top+swell(foe.x,foe.z,ride),z:foe.z-ride.z,
    left:foe.left<warn?Math.ceil(foe.left):0,name:foe.label,danger:foe.danger
   }))
  }
 }
}
