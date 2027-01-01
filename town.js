// Draws the city of the daily drive: buildings, traffic, lights and the sand
// piles outside the sand shops. The streets are drawn by the ground.
import * as T from 'three'
const project='gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);'
function instanced(kit,base,count,attributes,vertex,fragment){
 const g=new T.InstancedBufferGeometry()
 g.index=base.index
 for(const name of Object.keys(base.attributes))g.setAttribute(name,base.attributes[name])
 const data={}
 for(const [name,size] of Object.entries(attributes)){
  data[name]=new T.InstancedBufferAttribute(new Float32Array(count*size),size)
  data[name].setUsage(T.DynamicDrawUsage)
  g.setAttribute(name,data[name])
 }
 g.instanceCount=0
 const mesh=new T.Mesh(g,new T.ShaderMaterial({
  uniforms:kit.uniforms,vertexShader:kit.common+vertex,fragmentShader:kit.common+fragment
 }))
 mesh.frustumCulled=false
 return {mesh,count,fill(rows){
  const n=Math.min(count,rows.length)
  for(const [name,size] of Object.entries(attributes)){
   const array=data[name].array
   for(let i=0;i<n;i++)for(let k=0;k<size;k++)array[i*size+k]=rows[i][name][k]
   data[name].needsUpdate=true
  }
  g.instanceCount=n
 }}
}
// Boxes joined into one shape, each vertex tagged with the part it belongs to.
function joined(parts){
 const xyz=[],nrm=[],tag=[],index=[]
 parts.forEach(([w,h,d,x,y,z],part)=>{
  const box=new T.BoxGeometry(w,h,d).translate(x,y,z),start=xyz.length/3
  xyz.push(...box.attributes.position.array);nrm.push(...box.attributes.normal.array)
  for(let i=0;i<box.attributes.position.count;i++)tag.push(part)
  for(const i of box.index.array)index.push(start+i)
  box.dispose()
 })
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
 g.setAttribute('normal',new T.Float32BufferAttribute(nrm,3))
 g.setAttribute('part',new T.Float32BufferAttribute(tag,1))
 g.setIndex(index)
 return g
}
// Turns a shape about the vertical and sets it down beside the worm.
const placed=`
 float ca=cos(place.z),sa=sin(place.z);
 p=vec3(place.x+l.x*ca+l.z*sa,l.y,place.y-l.x*sa+l.z*ca);
 v=vec3(normal.x*ca+normal.z*sa,normal.y,-normal.x*sa+normal.z*ca);`
export function createTown(kit){
 const object=new T.Group()
 const buildings=instanced(kit,new T.BoxGeometry(1,1,1).translate(0,.5,0),260,{lot:4,rise:3},`
  attribute vec4 lot;
  attribute vec3 rise;
  varying vec3 at,size,info;
  void main(){
   size=vec3(lot.z,rise.x,lot.w);info=rise;v=normal;
   at=position*size;
   p=vec3(lot.x-origin.x,0.,lot.y-origin.y)+at;
   ${project}
  }`,`
  varying vec3 at,size,info;
  void main(){
   vec3 n=normalize(v),eye=normalize(cameraPosition-p);
   float seed=info.y,shop=info.z,glow=0.;
   // Brick, render, concrete or dark cladding.
   float pick=fract(seed*5.3);
   vec3 wall=pick<.3?vec3(.47,.25,.18):pick<.55?vec3(.68,.63,.55):pick<.8?vec3(.43,.44,.46):vec3(.2,.23,.27);
   wall=mix(wall,vec3(.95,.68,.2),shop);
   vec3 c;
   if(n.y>.5){
    // A flat roof with a parapet and plant on it.
    vec2 rim=size.xz*.5-abs(at.xz);
    float unit=step(.78,hash(floor(at.xz/3.5)+seed*40.))*step(3.5,min(rim.x,rim.y));
    c=mix(vec3(.27,.27,.28),vec3(.5,.5,.52),unit)*(.85+.25*noise(at.xz*.9));
    c=mix(wall*.7,c,step(.6,min(rim.x,rim.y)));
   }else{
    float u=abs(n.x)>.5?at.z:at.x,y=at.y,side=abs(n.x)>.5?17.:0.;
    float bay=2.5+1.3*fract(seed*7.7),storey=3.3,tower=step(.74,fract(seed*3.1))*(1.-shop);
    vec2 cell=vec2(floor(u/bay),floor(y/storey)),f=vec2(fract(u/bay),fract(y/storey));
    float frame=mix(.17,.04,tower);
    float pane=step(frame,f.x)*step(f.x,1.-frame)*step(mix(.3,.07,tower),f.y)*step(f.y,.84);
    pane*=step(storey,y)*step(y,size.y-1.)*(1.-shop);
    float rough=.85+.2*noise(vec2(u,y)*1.7)+.1*noise(vec2(u,y)*9.);
    // Courses of brick on the brick ones.
    if(pick<.3)rough*=.88+.12*step(.1,fract(y/.32))*step(.06,fract(u/.7+.5*floor(y/.32)));
    c=wall*rough;
    vec3 glass=sky(reflect(-eye,n))*.5+vec3(.02,.035,.05);
    float lit=step(.58,hash(cell+seed*91.+side));
    c=mix(c,glass,pane);
    glow=pane*lit*(.5+.5*hash(cell.yx+seed*13.));
    if(y<storey){
     // Shopfronts at street level, under an awning.
     float front=step(.08,fract(u/(bay*2.)))*step(.5,y)*step(y,2.7);
     c=mix(c,glass*.8,front*(1.-shop));
     glow=max(glow,front*.55*step(.4,hash(vec2(floor(u/(bay*2.)),seed*50.+side)))*(1.-shop));
     vec3 awning=.5+.5*cos(6.2831853*(seed*9.+vec3(0.,.33,.67)));
     c=mix(c,awning*.6,step(2.7,y)*step(y,3.15)*(1.-shop));
    }
    if(shop>.5){
     // The sand shop: striped like a windbreak, with a wide dark doorway.
     c=mix(c,vec3(.96,.93,.86),step(.5,fract(u/2.4))*step(3.4,y)*step(y,5.2));
     c=mix(c,vec3(.08,.07,.06),step(abs(u),4.5)*step(y,3.2));
     glow=step(abs(u),4.5)*step(y,3.2)*.35;
    }
   }
   float light=max(dot(n,sun),0.);
   lampN=n;lampA=c;
   vec3 lit=c*(.44+.16*n.y+1.02*light);
   gl_FragColor=vec4(haze(lit)+night*glow*vec3(1.,.74,.4),1.);
  }`)
 const cars=instanced(kit,joined([[1.9,.78,4.4,0,.62,0],[1.66,.62,2.3,0,1.3,-.25],[1.25,.16,.3,0,1.68,-.1]]),48,{place:4,look:4},`
  attribute float part;
  attribute vec4 place,look;
  varying vec3 local;
  varying vec4 tint;
  varying float piece;
  void main(){
   vec3 l=position;
   // Only a patrol car has the bar of lights.
   if(part>1.5&&look.w<.5)l*=0.;
   local=l;tint=look;piece=part;
   // Flattened: spread wide and a hand high.
   l.y*=1.-.88*place.w;l.xz*=1.+.22*place.w;
   ${placed}
   ${project}
  }`,`
  varying vec3 local;
  varying vec4 tint;
  varying float piece;
  void main(){
   vec3 n=normalize(v),eye=normalize(cameraPosition-p);
   vec3 c=tint.rgb;
   float glow=0.;
   vec3 beam=vec3(1.,.93,.75);
   if(tint.w>.5){
    // White with a dark band, and red and blue on the roof.
    c=mix(vec3(.9),vec3(.06,.1,.3),step(abs(local.y-.62),.16));
    if(piece>1.5){
     float turn=step(.5,fract(clock*2.6+step(0.,local.x)*.5));
     c=local.x<0.?vec3(1.,.08,.05):vec3(.1,.25,1.);
     beam=c;glow=2.2*turn;c*=.3+turn;
    }
   }
   if(piece>.5&&piece<1.5&&abs(n.y)<.5)c=sky(reflect(-eye,n))*.45+vec3(.02,.03,.04);
   // Tyres in the shadow under the sills.
   c*=mix(.25,1.,smoothstep(.3,.5,local.y));
   if(piece<.5&&abs(local.x)>.45&&local.y>.55&&local.y<.85){
    if(local.z>2.15){beam=vec3(1.,.95,.8);glow=.5+night;}
    if(local.z<-2.15){beam=vec3(1.,.1,.06);glow=.35+.6*night;}
   }
   float light=max(dot(n,sun),0.);
   c*=.46+.2*n.y+1.05*light;
   c+=vec3(1.,.9,.75)*.3*pow(max(0.,dot(n,normalize(sun+eye))),40.);
   lampN=n;lampA=tint.rgb;
   gl_FragColor=vec4(haze(c)+beam*glow,1.);
  }`)
 const signals=instanced(kit,joined([[.3,7,.3,0,3.5,0],[1.1,2.9,.7,0,7.2,0]]),100,{place:4},`
  attribute float part;
  attribute vec4 place;
  varying vec3 local;
  varying float piece,state;
  void main(){
   vec3 l=position;
   local=l;piece=part;state=place.w;
   ${placed}
   ${project}
  }`,`
  varying vec3 local;
  varying float piece,state;
  void main(){
   vec3 n=normalize(v);
   vec3 c=vec3(.09,.09,.1)*(.5+.2*n.y+max(dot(n,sun),0.));
   vec3 shine=vec3(0.);
   // Three lamps on the face towards the traffic, and on the back as well.
   if(piece>.5&&abs(local.z)>.3){
    for(int k=0;k<3;k++){
     float f=float(k),d=length(local.xy-vec2(0.,8.1-.9*f));
     vec3 hue=k==0?vec3(1.,.1,.06):k==1?vec3(1.,.62,.05):vec3(.1,1.,.35);
     float on=abs(2.-f-state)<.5?1.:.06;
     shine+=hue*on*(1.-smoothstep(.3,.38,d))*1.7;
    }
   }
   lampN=n;lampA=vec3(.1);
   gl_FragColor=vec4(haze(c)+shine,1.);
  }`)
 const piles=instanced(kit,new T.ConeGeometry(5.2,4.6,18,4).translate(0,2.3,0),6,{place:4},`
  attribute vec4 place;
  varying vec3 local;
  void main(){
   vec3 l=position*place.w;
   local=position;
   ${placed}
   p.xz+=.5*(noise(position.xz*1.3+position.y)-.5)*position.y;
   ${project}
  }`,`
  varying vec3 local;
  void main(){
   vec3 n=normalize(cross(dFdx(p),dFdy(p)));
   vec3 c=vec3(.84,.66,.42)*(.8+.3*noise(local.xz*4.+local.y*3.));
   lampN=n;lampA=c;
   gl_FragColor=vec4(haze(c*(.42+.2*n.y+.95*max(dot(n,sun),0.))),1.);
  }`)
 for(const part of [buildings,cars,signals,piles])object.add(part.mesh)
 let drawn=null
 const hue=t=>{
  // Mostly white, grey, black and silver, as on any street, and a few bright ones.
  const shade=[[.82,.82,.8],[.1,.1,.11],[.45,.46,.48],[.62,.08,.07],[.1,.2,.5],[.75,.6,.1],[.12,.33,.2],[.3,.3,.32]]
  return shade[Math.floor(t*shade.length)%shade.length]
 }
 return {object,update(city,ride){
  // The buildings change only when the worm enters another block.
  if(drawn!==city.blocks){
   drawn=city.blocks
   buildings.fill(city.blocks.map(b=>({lot:[b.x,b.z,b.w,b.d],rise:[b.h,b.seed,b.kind]})))
  }
  cars.fill(city.cars.map(car=>({
   place:[car.x-ride.x,car.z-ride.z,car.heading,car.flat],look:[...hue(car.paint),car.patrol?1:0]
  })))
  signals.fill(city.signals.map(s=>({place:[s.x-ride.x,s.z-ride.z,s.heading,s.state]})))
  piles.fill(city.pumps.map(pump=>({place:[pump.x+15.5-ride.x,pump.z-ride.z,pump.x*.1,.45+.55*pump.stock]})))
  object.updateMatrixWorld(true)
 },dispose(){
  object.removeFromParent()
  for(const mesh of object.children){mesh.geometry.dispose();mesh.material.dispose()}
 }}
}
