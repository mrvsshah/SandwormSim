import {SpiceRun,Hunted,OldOne,Thumpers,Guild} from './enemies.mjs'
import {DeepDesert} from './deep.mjs'
import {City} from './city.mjs'
// Level data, the mission state machine and saved progress. No DOM, no Three.js.
//
// ready: false shows a level as coming soon and refuses to start it.
// encounter: the class from enemies.mjs that runs the level.
// health: what the player can lose before the level is lost, with its HUD label.
// outro: seconds before the results of a win, where the usual ones are too few.
// par: the third star. The first is for winning, the second for full health.
// endless: the level cannot be won. rank gives the seconds survived for
// each star.
export const levels=[
 {
  id:'spice',name:'Spice Run',ready:true,encounter:SpiceRun,
  brief:'Ram 4 harvesters before they get away.',
  task:'Ram the harvesters',goal:4,
  health:2,healthName:'Escapes left',
  won:'The spice is yours',
  flawless:'No harvester escaped',
  par:{name:'Finished within 30 seconds',met:m=>m.time<=30}
 },
 {
  id:'hunted',name:'Hunted',ready:true,encounter:Hunted,
  brief:'Bring down 3 ornithopters.',
  task:'Bring down the ornithopters',goal:3,
  health:4,healthName:'Health',
  won:'The sky is clear',
  flawless:'No damage taken',
  par:{name:'Every pass caught',met:m=>m.encounter.misses===0}
 },
 {
  id:'rival',name:'The Old One',ready:true,encounter:OldOne,
  brief:'Strike the pale flank of a rival worm 3 times.',
  task:'Strike the pale flank',goal:3,
  health:4,healthName:'Health',
  won:'The desert has one master',outro:4.8,
  flawless:'No damage taken',
  par:{name:'Won in 4 crossings',met:m=>m.encounter.count<=4}
 },
 {
  id:'thumper',name:'Thumper Line',ready:true,encounter:Thumpers,
  brief:'Reach 6 thumpers before they fall silent.',
  task:'Reach the thumpers',goal:6,
  health:2,healthName:'Misses left',
  won:'The worm answers every call',
  flawless:'No thumper fell silent',
  par:{name:'Finished within 55 seconds',met:m=>m.time<=55}
 },
 {
  id:'guild',name:'The Guild\'s Claim',ready:true,encounter:Guild,
  brief:'Shake off 6 navigators who have come for your worm.',
  task:'Shake off the navigators',goal:6,
  health:3,healthName:'Health',
  won:'The worm stays free',
  flawless:'Never taken',
  par:{name:'Held for under 3 seconds in all',met:m=>m.encounter.held<3}
 },
 {
  // city: flat streets in place of the dunes.
  id:'city',name:'Sandworm as your daily drive',ready:true,encounter:City,city:true,
  brief:'Run 5 errands across town. Keep the sand tank filled.',
  task:'Run the errands',goal:5,
  health:3,healthName:'Licence points',
  won:'Home at last',
  flawless:'Kept a clean licence',
  par:{name:'Kept the bill under $40,000',met:m=>m.encounter.bill<40000}
 },
 {
  id:'deep',name:'Deep Desert',ready:true,encounter:DeepDesert,endless:true,
  brief:'Everything the desert has, at random. Last as long as you can.',
  task:'Deep desert',goal:0,
  health:5,healthName:'Health',
  rank:[60,120,180]
 }
]
const intro=2.5,outro=2.4,immunity=1.5

export class Mission {
 constructor(index,{terrain,random=Math.random}){
  this.index=index
  this.level=levels[index]
  this.state='intro'
  // time counts play only. age also runs through the intro and the ending.
  this.time=this.age=this.ending=this.safe=0
  this.hits=0
  this.health=this.level.health
  this.task=this.level.task
  this.reason=''
  // prompt is what to do right now. The encounter sets it on every step.
  this.prompt=this.notice='';this.noticeLeft=0
  this.events=[]
  this.encounter=new this.level.encounter({terrain,random})
  this.say(this.level.brief,intro+1.5)
 }
 get live(){return this.state==='intro'||this.state==='playing'}
 get done(){return !this.live&&this.ending>=this.outro}
 // A level can take longer to show how it was won.
 get outro(){return this.state==='won'&&this.level.outro||outro}
 get stars(){return this.state==='won'||this.level.endless?this.earned.filter(Boolean).length:0}
 get earned(){
  if(this.level.endless)return this.level.rank.map(seconds=>this.time>=seconds)
  return [this.state==='won',this.health===this.level.health,this.level.par.met(this)]
 }
 get message(){return this.prompt||(this.noticeLeft>0?this.notice:'')}
 // Move the worm and its enemies in lockstep. These are the same substeps
 // Ride takes by itself, so riding feels no different in a mission.
 advance(dt,ride,keys){
  while(dt>1e-9){
   const h=Math.min(dt,1/90)
   dt-=h
   ride.advance(h,keys)
   if(keys.hook)keys={...keys,hook:0}
   this.step(h,ride)
  }
 }
 step(h,ride){
  this.age+=h
  if(this.state==='playing')this.time+=h
  else if(!this.live)this.ending+=h
  else if(this.age>=intro)this.state='playing'
  this.safe=Math.max(0,this.safe-h)
  this.noticeLeft=Math.max(0,this.noticeLeft-h)
  this.prompt=''
  this.encounter.step(h,ride,this)
  if(!this.live)this.prompt=''
 }
 // The encounter reports through these. All of them stop counting at the end.
 say(text,seconds=2){this.notice=text;this.noticeLeft=seconds}
 // stage names the models an event belongs to, where a level mixes several.
 emit(type,at,stage){this.events.push({type,x:at?.x,y:at?.y,z:at?.z,stage})}
 score(at){
  if(!this.live)return
  this.hits++;this.emit('score',at)
  if(this.hits>=this.level.goal)this.end('won',this.level.won)
 }
 // A blow to the worm. Returns false during the immunity after the last one.
 hurt(reason,at,stage){
  if(!this.live||this.safe>0)return false
  this.safe=immunity
  this.emit('hurt',at,stage);this.spend(reason)
  return true
 }
 // Lose health without a blow, such as a target getting away.
 miss(reason,at){
  if(!this.live)return
  this.emit('miss',at);this.spend(reason)
 }
 spend(reason){
  this.health--
  if(this.health<=0)this.end('lost',reason)
 }
 lose(reason){if(this.live)this.end('lost',reason)}
 end(state,reason){
  this.state=state;this.reason=reason
  this.emit(state);this.say(reason,this.outro)
 }
 // Events since the last call, for effects and sound.
 drain(){return this.events.splice(0)}
}

const progressKey='crossing.progress.v1'
// Takes a function because reading localStorage itself can throw.
export class Progress {
 constructor(storage){
  this.storage=storage
  this.stars=this.load()
 }
 // Every level is open from the start, so each result counts by itself.
 load(){
  let stars=[]
  try{stars=JSON.parse(this.storage().getItem(progressKey)).stars}catch{} // Storage can be disabled for local files.
  const valid=Array.isArray(stars)
  return levels.map((_,i)=>valid&&[1,2,3].includes(stars[i])?stars[i]:0)
 }
 status(i){
  if(!levels[i])return 'none'
  return levels[i].ready?'open':'soon'
 }
 record(mission){
  const {index,stars}=mission
  // Another tab may have saved since.
  this.stars=this.load().map((n,i)=>Math.max(n,this.stars[i]))
  if(stars<=this.stars[index])return
  this.stars[index]=stars
  try{this.storage().setItem(progressKey,JSON.stringify({stars:this.stars}))}catch{}
 }
}
