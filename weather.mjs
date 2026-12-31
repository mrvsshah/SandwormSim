// The time of day and the sandstorms. No DOM, no Three.js, and all chance
// comes in through random.
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)}
// A full day in seconds of riding: daylight, sunset, night and sunrise.
export const day={light:65,dusk:16,dark:55,dawn:16}
export const dayLength=day.light+day.dusk+day.dark+day.dawn
// How far into the night a ride is, from 0 at noon to 1 at midnight.
export function darkness(time){
 const t=(time%dayLength+dayLength)%dayLength,set=day.light,dark=set+day.dusk,rise=dark+day.dark
 return t<dark?smooth(set,dark,t):1-smooth(rise,dayLength,t)
}
// Where the sun or the moon shows, given where the light comes from. Halfway
// between day and night it is under the horizon.
export function orbAt([x,y,z],night){
 const sink=Math.sin(Math.PI*night),flat=Math.hypot(x,z)
 const height=y-(y+.22)*sink,scale=Math.sqrt(Math.max(1e-6,1-height*height))/flat
 return [x*scale,height,z*scale]
}

// Storms blow across the rider's path. One the rider calls up lasts until it
// is sent away. Others arrive by themselves while roaming is set.
export const gale=4.2
export class Storm {
 constructor(random=Math.random){
  this.random=random
  this.reset()
 }
 reset(){
  this.strength=this.time=0
  this.active=false;this.left=0
  this.wait=50+30*this.random()
  this.angle=0
 }
 // Mostly from the side, so that it pushes the worm off its line.
 begin(heading=0,seconds=Infinity){
  this.active=true;this.left=seconds
  this.angle=heading+(this.random()<.5?-1:1)*(Math.PI/2+(this.random()-.5)*1.1)
 }
 end(){
  this.active=false
  this.wait=70+50*this.random()
 }
 toggle(heading){
  if(this.active)this.end()
  else this.begin(heading)
 }
 step(dt,heading,roaming){
  this.time+=dt
  if(this.active){
   this.left-=dt
   if(this.left<=0)this.end()
  }else if(roaming){
   this.wait-=dt
   if(this.wait<=0)this.begin(heading,28+16*this.random())
  }
  // It builds over a few seconds and takes longer to blow itself out.
  const rate=this.active?dt/5:-dt/8
  this.strength=Math.max(0,Math.min(1,this.strength+rate))
 }
 // Gusts come and go on top of a steady wind.
 get gust(){return .72+.2*Math.sin(this.time*.83)+.08*Math.sin(this.time*2.9+1.3)}
 // Metres a second, in world x and z.
 get push(){
  const force=gale*this.strength*this.gust
  return [Math.sin(this.angle)*force,Math.cos(this.angle)*force]
 }
}

// Spice blooms: one patch at most in every cell of a grid over the desert,
// always in the same place. A worm on the surface gathers the one it crosses.
// About one in four is a spice blow, which goes off as the worm comes near,
// throws it into the air and scatters smaller blooms around.
export const bloomCell=84,bloomRadius=5.5,bloomReach=2,blowRadius=10,looseLife=30
const fract=x=>x-Math.floor(x)
const chance=(i,j,k)=>fract(Math.sin(i*127.1+j*311.7+k*74.7)*43758.5453)
export class Blooms {
 constructor(){this.reset()}
 reset(){this.taken=new Map();this.count=0;this.loose=[]}
 at(i,j){
  // None beside the start, and none in three cells out of ten.
  if((!i&&!j)||chance(i,j,0)<.3)return null
  const key=i+','+j
  return {key,blow:chance(i,j,3)<.27,x:(i+.15+.7*chance(i,j,1))*bloomCell,z:(j+.15+.7*chance(i,j,2))*bloomCell,taken:this.taken.get(key)}
 }
 // Those around a place, nearest first. taken is when one was gathered.
 near(x,z){
  const i=Math.floor(x/bloomCell),j=Math.floor(z/bloomCell),found=[]
  for(let a=-bloomReach;a<=bloomReach;a++)for(let b=-bloomReach;b<=bloomReach;b++){
   const bloom=this.at(i+a,j+b)
   if(bloom)found.push(bloom)
  }
  for(const bloom of this.loose)found.push({...bloom,taken:this.taken.get(bloom.key)})
  const far=b=>(b.x-x)**2+(b.z-z)**2
  return found.sort((a,b)=>far(a)-far(b))
 }
 // The bloom under the head of the worm, once. A blow goes off from further
 // away and leaves five small blooms in a ring, for a while.
 gather(ride){
  this.loose=this.loose.filter(bloom=>ride.time<bloom.until)
  if(ride.charge>.5||ride.height>4.5)return null
  const bloom=this.near(ride.x,ride.z).find(bloom=>bloom.taken===undefined&&Math.hypot(bloom.x-ride.x,bloom.z-ride.z)<(bloom.blow?blowRadius:bloomRadius))
  if(!bloom)return null
  this.taken.set(bloom.key,ride.time);this.count++
  if(bloom.blow)for(let i=0;i<5;i++){
   const a=ride.heading+(i-2)*.5,far=38+6*(i%2)
   this.loose.push({key:bloom.key+'/'+i,small:true,x:bloom.x+far*Math.sin(a),z:bloom.z+far*Math.cos(a),until:ride.time+looseLife})
  }
  return bloom
 }
}
