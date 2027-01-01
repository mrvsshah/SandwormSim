// The deep desert: an endless ride in which the other levels come and go at
// random, more of them at once as time goes on. No DOM, no Three.js.
import {SpiceRun,Hunted,OldOne,Thumpers,Guild} from './enemies.mjs'
// Each act is a level cut short: over once goal of its targets are dealt
// with, or after limit seconds. stage names the models that draw it.
export const acts={
 spice:{make:SpiceRun,goal:3,limit:55,opening:'Harvesters. Ram them'},
 hunted:{make:Hunted,goal:2,limit:70,opening:'Ornithopters overhead'},
 thumper:{make:Thumpers,goal:3,limit:50,opening:'Thumpers are calling'},
 guild:{make:Guild,goal:2,limit:50,opening:'The Guild has found you'},
 rival:{make:OldOne,goal:1,limit:60,opening:'A rival worm is near'}
}
// Seconds survived at which a second and a third act may run together.
export const crowd=[40,110],points={score:100,act:250,spice:50}
const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
// What an act sees in place of the mission. It can hurt the worm, but it
// cannot win or lose the ride, and a target that gets away costs nothing.
function stand(mission,act,desert){
 return {
  hits:0,lost:false,task:'',level:{goal:act.goal,task:''},
  get live(){return mission.live&&act.live},
  get state(){return this.live?'playing':'won'},
  get prompt(){return mission.prompt},
  set prompt(text){if(text)mission.prompt=text},
  say(text,seconds){if(text)mission.say(text,seconds)},
  emit(type,at){if(type!=='won'&&type!=='lost')mission.emit(type,at,act.id)},
  score(at){
   if(!this.live)return
   this.hits++;desert.points+=points.score
   mission.emit('score',at,act.id)
  },
  hurt(reason,at){return this.live&&mission.hurt('The deep desert has taken you',at,act.id)},
  miss(reason,at){if(this.live)mission.emit('miss',at,act.id)},
  lose(){this.lost=true}
 }
}
export class DeepDesert {
 constructor({terrain,random}){
  this.terrain=terrain;this.random=random
  this.acts=[]
  this.points=0;this.wait=2.5;this.last=''
  this.still=0
 }
 get foes(){return this.acts.flatMap(act=>act.encounter.foes)}
 running(id){return this.acts.some(act=>act.id===id)}
 start(id,mission){
  const act={id,...acts[id],live:true,age:0,closing:0}
  act.encounter=new act.make({terrain:this.terrain,random:this.random})
  act.mission=stand(mission,act,this)
  this.acts.push(act);this.last=id
  mission.say(act.opening,2.6)
  return act
 }
 // Drum sand calls up an act out of turn, if it is not on already.
 summon(id){this.called=id}
 step(h,ride,mission){
  mission.task='Deep desert · '+clock(mission.time)+' · '+this.points
  for(const act of this.acts){
   act.age+=h
   act.encounter.step(h,ride,act.mission)
   if(act.live&&(act.mission.hits>=act.goal||act.mission.lost||act.age>act.limit)){
    act.live=false
    if(act.mission.hits>=act.goal){
     this.points+=points.act
     if(mission.live)mission.say('Seen off. '+points.act+' points')
    }
   }
   // Leave what remains on the sand for a while, as a level does at its end.
   if(!act.live)act.closing+=h
  }
  this.acts=this.acts.filter(act=>act.closing<5)
  if(mission.state!=='playing')return
  // Nothing rests out here. The sand takes a worm that stops.
  this.still=ride.speed<6?this.still+h:0
  if(this.still>4)mission.prompt='Keep moving'
  if(this.still>8){
   mission.hurt('The sand took a worm at rest',ride)
   this.still=4
  }
  if(this.called){
   if(!this.running(this.called))this.start(this.called,mission)
   this.called=''
  }
  const room=1+crowd.filter(t=>mission.time>=t).length
  if(this.acts.filter(act=>act.live).length>=room)return
  this.wait-=h
  if(this.wait>0)return
  // Never the one just seen, and never two of a kind.
  const free=Object.keys(acts).filter(id=>id!==this.last&&!this.running(id))
  this.start(free[Math.floor(this.random()*free.length)%free.length],mission)
  this.wait=Math.max(4,12-mission.time/25)
 }
}
