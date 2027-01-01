// A plain rider for the tests: chase the easiest target at full throttle.
// Self-contained, because check.mjs also runs it inside the page.
export function autopilot(ride,encounter){
 let best=null
 for(const foe of encounter.foes){
  if(!foe.marked)continue
  let time=0,turn=0
  // Aim where the target will be on arrival.
  for(let i=0;i<3;i++){
   const x=foe.x+Math.sin(foe.heading)*foe.speed*time-ride.x
   const z=foe.z+Math.cos(foe.heading)*foe.speed*time-ride.z
   turn=Math.atan2(x,z)-ride.heading
   turn=Math.atan2(Math.sin(turn),Math.cos(turn))
   time=Math.hypot(x,z)/19+Math.abs(turn)
  }
  if(!best||time<best.time)best={time,turn,near:Math.hypot(foe.x-ride.x,foe.z-ride.z)<32}
 }
 if(!best)return {gas:true}
 // Slow down for a target inside the turning circle.
 const tight=best.near&&Math.abs(best.turn)>.8&&ride.speed>8
 return {gas:!tight,brake:tight,left:best.turn>.05,right:best.turn<-.05}
}
// A rider with human reactions for Level 2: it sees each prompt delay seconds
// late, holds Dive while told to, taps Jump and steers for the ornithopter.
// Also self-contained. Call it once per run, since it remembers the prompts.
export function hunter(delay=.5){
 const seen=[]
 let tapped=-Infinity
 return (ride,encounter,mission)=>{
  const now=ride.time
  seen.push({now,prompt:mission.prompt})
  while(seen.length>1&&seen[1].now<=now-delay)seen.shift()
  const prompt=seen[0].now<=now-delay?seen[0].prompt:''
  const foe=encounter.foes.find(foe=>foe.kind==='thopter'&&foe.marked)
  let turn=0
  if(foe){
   turn=Math.atan2(foe.x-ride.x,foe.z-ride.z)-ride.heading
   turn=Math.atan2(Math.sin(turn),Math.cos(turn))
  }
  if(prompt==='Jump'&&!ride.flying&&now-tapped>.4)tapped=now
  return {gas:true,left:turn>.05,right:turn<-.05,dive:prompt==='Dive',rise:now-tapped<.12}
 }
}
// A rider for Level 3, also late by delay: straight on at full throttle, a tap
// on Jump when told to, and out of the way of the mouth when warned. style
// chooses how: brake, or steer behind it and straighten out.
export function slayer(delay=.5,style='brake'){
 const seen=[]
 let tapped=-Infinity
 return (ride,encounter,mission)=>{
  const now=ride.time
  seen.push({now,prompt:mission.prompt})
  while(seen.length>1&&seen[1].now<=now-delay)seen.shift()
  const prompt=seen[0].now<=now-delay?seen[0].prompt:''
  if(prompt==='Jump'&&!ride.flying&&now-tapped>1)tapped=now
  const warned=prompt.startsWith('Mouth'),brake=warned&&style==='brake',turn=warned&&style==='steer'
  return {gas:!brake,brake,left:turn&&prompt.endsWith('left'),right:turn&&prompt.endsWith('right'),rise:now-tapped<.12}
 }
}
// A rider for Level 5, late by delay: full throttle, a steady turn away from
// the nearest casket, and under the sand for as long as one is close.
export function evader(delay=.3,reach=15){
 const seen=[]
 return (ride,encounter)=>{
  const now=ride.time
  let near=Infinity,side=0
  for(const foe of encounter.foes){
   if(foe.state!=='hunting')continue
   const x=foe.x-ride.x,z=foe.z-ride.z,far=Math.hypot(x,z)
   if(far<near){near=far;side=Math.sin(Math.atan2(x,z)-ride.heading)}
  }
  seen.push({now,near,side})
  while(seen.length>1&&seen[1].now<=now-delay)seen.shift()
  const then=seen[0].now<=now-delay?seen[0]:{near:Infinity,side:0}
  return {gas:true,dive:then.near<reach,left:then.near<45&&then.side<0,right:then.near<45&&then.side>=0}
 }
}
// For the city: make for the errand, or for sand when what is in the tank
// would not reach the errand and a shop after it. It goes under the streets
// to get there, which nobody sensible would pay for.
export function commuter(pumpsNear){
 let filling=false,planned='',pinned=0,under=0
 const far=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
 return (ride,city)=>{
  const {stop,shop,sand}=city
  const after=pumpsNear(stop.x,stop.z)[0]
  // Decide once for each errand, and again only if the tank will not last.
  const errand=stop.x+','+stop.z,reach=far(ride,stop)*1.5/16
  if(shop.visible&&(sand<reach+3||(errand!==planned&&sand<6+reach+(after?far(stop,after):0)*1.5/16)))filling=true
  if(shop.visible)planned=errand
  if(sand>38||!shop.visible)filling=false
  const goal=filling?shop:stop
  const x=goal.x-ride.x,z=goal.z-ride.z,gap=Math.hypot(x,z)
  const turn=Math.atan2(Math.sin(Math.atan2(x,z)-ride.heading),Math.cos(Math.atan2(x,z)-ride.heading))
  const close=gap<9
  // Pinned against a wall short of the mark: go under it.
  pinned=!close&&ride.speed<2.7?pinned+1/60:0
  if(pinned>1.2)under=1
  under-=1/60
  return {
   gas:!close&&ride.speed<(gap<40?Math.max(3.5,gap/4):99),brake:close||ride.speed>Math.max(4,gap/3),
   dive:gap>21||under>0,left:!close&&turn>.04,right:!close&&turn<-.04
  }
 }
}
