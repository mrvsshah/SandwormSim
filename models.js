import * as T from 'three'

const tau=Math.PI*2
const project='gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);'
function model(kit){
 const object=new T.Group()
 function add(g,extra,vert,frag,order=0){
  const material=new T.ShaderMaterial({
   uniforms:{...kit.uniforms,...extra},vertexShader:kit.common+vert,fragmentShader:kit.common+frag,
   transparent:!!order,depthWrite:!order,side:T.DoubleSide
  })
  material.forceSinglePass=true
  const mesh=new T.Mesh(g,material)
  mesh.frustumCulled=false;mesh.renderOrder=order
  object.add(mesh)
  return mesh
 }
 function finish(move){
  return {object,update(state,dt){
   move(state,dt)
   object.updateMatrixWorld(true)
  },dispose(){
   object.removeFromParent()
   for(const mesh of object.children){
    mesh.geometry.dispose()
    mesh.material.dispose()
   }
   object.clear()
  }}
 }
 return {object,add,finish}
}

const iron=0x453c34,coal=0x211f1d,sand=0xa88862,brass=0xc28a49,glass=0x243033
// Batch all the panels attached to one hinge into a single draw.
function parts(m,burn){
 const xyz=[],rgb=[],index=[]
 function vertex(x,y,z,c){
  xyz.push(x,y,z)
  rgb.push(c>>16,c>>8&255,c&255)
 }
 function solid(g,c,x,y,z,rx=0,ry=0,rz=0){
  g.rotateX(rx);g.rotateY(ry);g.rotateZ(rz);g.translate(x,y,z)
  const start=xyz.length/3,a=g.attributes.position
  for(let i=0;i<a.count;i++)vertex(a.getX(i),a.getY(i),a.getZ(i),c)
  if(g.index)for(const i of g.index.array)index.push(start+i)
  else for(let i=0;i<a.count;i++)index.push(start+i)
  g.dispose()
 }
 function box(c,x,y,z,w,h,d,...angles){
  solid(new T.BoxGeometry(w,h,d),c,x,y,z,...angles)
 }
 function drum(c,x,y,z,r,h,rx=0,rz=0,top=r){
  solid(new T.CylinderGeometry(top,r,h,10),c,x,y,z,rx,0,rz)
 }
 // Octagonal sections along the keel, with a separate finish for the canopy.
 function hull(c,rows,roof=c){
  let last
  for(const row of rows){
   const [z,y,w,h]=row
   const base=xyz.length/3
   for(const [a,b] of [[1,.28],[.57,1],[-.57,1],[-1,.28],[-1,-.47],[-.59,-1],[.59,-1],[1,-.47]]){
    vertex(w*a,y+h*b,z,b>0?roof:c)
   }
   if(last!=null)for(let i=0;i<8;i++){
    const j=(i+1)%8
    index.push(last+i,last+j,base+i,base+i,last+j,base+j)
   }
   if(last==null||row===rows.at(-1))for(let i=1;i<7;i++)index.push(base,base+i,base+i+1)
   last=base
  }
 }
 function mesh(){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setAttribute('paint',new T.Uint8BufferAttribute(rgb,3,true))
  g.setIndex(index)
  return m.add(g,{burn},`
   attribute vec3 paint;
   varying vec3 tint,local;
   void main(){
    local=position;tint=paint;
    p=(modelMatrix*vec4(position,1.)).xyz;
    ${project}
   }`,`
   varying vec3 tint,local;
   uniform float burn;
   void main(){
    vec3 n=normalize(cross(dFdx(p),dFdy(p)));
    vec3 eye=normalize(cameraPosition-p);
    vec2 q=local.xy+local.z*vec2(.35,.83);
    float grit=noise(q*39.);
    float wear=.78+.17*noise(q*3.)+.18*grit;
    float light=max(dot(n,sun),0.);
    vec3 c=tint*wear*(.45+.19*n.y+light*1.12);
    c+=vec3(1.,.79,.52)*(.24*pow(max(0.,dot(n,normalize(sun+eye))),26.)+.1*pow(1.-abs(dot(n,eye)),4.));
    if(tint.b>tint.r)c+=sky(reflect(-eye,n))*(.12+.28*max(0.,n.y));
    c*=1.-burn*.72;
    gl_FragColor=vec4(haze(c),1.);
   }`)
 }
 return {box,drum,hull,solid,mesh}
}

function pose(object,s){
 object.position.set(s.x,s.y,s.z)
 object.rotation.set(-s.pitch,s.heading,s.roll,'YXZ')
}

// Camera-facing dust with a soft noisy edge. The emitter supplies centre, radius and opacity.
function cloud(m,count,extra,emit,ground=false){
 const g=new T.InstancedBufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
 g.setIndex([0,1,2,0,2,3]);g.instanceCount=count
 return m.add(g,extra,`
  uniform float age,power;
  varying vec2 uvq;
  varying vec4 tint;
  varying vec2 seedUV;
  varying float infoRadius;
  void main(){
   float id=float(gl_InstanceID),u=id/${count}.;
   vec3 seed=vec3(hash(vec2(id,5.)),hash(vec2(id,13.)),hash(vec2(id,27.)));
   seedUV=seed.xy*12.;
   vec3 q,c;
   float r,a;
   ${emit}
   p=(modelMatrix*vec4(q,1.)).xyz;
   uvq=position.xy;
   vec4 view=viewMatrix*vec4(p,1.);
   infoRadius=r*length(modelMatrix[0].xyz);
   view.xy+=uvq*infoRadius;
   tint=vec4(haze(c),a*smoothstep(.3,2.,-view.z));
   gl_Position=projectionMatrix*view;
  }`,`
  varying vec2 uvq;
  varying vec4 tint;
  varying vec2 seedUV;
  varying float infoRadius;
  void main(){
   float d=dot(uvq,uvq);
   if(d>1.)discard;
   vec2 q=uvq*3.+seedUV;
   float f=noise(q)*.6+noise(q*3.)*.4;
   float density=smoothstep(.0,.85,1.-d+(f-.5)*.82)*(1.-d);
   ${ground?`
   vec3 at=p+vec3(uvq,0.)*mat3(viewMatrix)*infoRadius;
   density*=smoothstep(-.12,.68,at.y-texture2D(field,(at.xz+origin+.25)/256.).r);`:''}
   gl_FragColor=vec4(tint.rgb*(.83+.32*f+.09*uvq.y),density*tint.a);
  }`,3)
}

export function createRocket(kit){
 const m=model(kit),b=parts(m,{value:0}),age={value:0}
 b.drum(iron,0,0,0,.19,1.72,Math.PI/2)
 b.drum(brass,0,0,1.07,.19,.47,Math.PI/2,0,.01)
 for(let i=0;i<2;i++)b.box(coal,0,0,-.62,.83,.06,.45,0,0,i*Math.PI/2)
 b.mesh()
 cloud(m,24,{age},`
  float t=fract(u+age*4.);
  q=vec3((seed.xy-.5)*t*.9,-.85-9.*t);
  r=.26+t*.99;a=1.-t;
  c=mix(vec3(2.,1.19,.46),vec3(.84,.73,.59),smoothstep(.0,.24,t));
 `)
 const forward=new T.Vector3(0,0,1),dir=new T.Vector3()
 return m.finish(s=>{
  m.object.position.set(s.x,s.y,s.z)
  m.object.quaternion.setFromUnitVectors(forward,dir.set(s.dx,s.dy,s.dz).normalize())
  age.value=s.time
 })
}

function decal(kit,g,tint,vertex,fragment){
 const m=model(kit),params={value:new T.Vector4()}
 m.add(g,{params,tint:{value:tint}},`
  uniform vec4 params;
  varying vec2 st;
  void main(){
   st=uv*2.-1.;
   ${vertex}
   p.y=texture2D(field,(p.xz+origin+.25)/256.).r+.065;
   ${project}
  }`,`
  uniform vec4 params;
  uniform vec3 tint;
  varying vec2 st;
  void main(){
   ${fragment}
   gl_FragColor=vec4(haze(tint),a*params.w);
  }`,1)
 return {m,params:params.value}
}

export function createShadow(kit,{width,length}){
 const {m,params}=decal(kit,new T.PlaneGeometry(width,length,14,18).rotateX(-Math.PI/2),
  new T.Color(.09,.064,.052),'p=(modelMatrix*vec4(position,1.)).xyz;',
  'float a=1.-smoothstep(.1,1.,dot(st,st));')
 return m.finish(s=>{
  m.object.position.set(s.x,0,s.z)
  m.object.rotation.y=s.heading
  params.w=s.alpha
 })
}

export function createRing(kit,{color}){
 const tint=Array.isArray(color)?new T.Vector3(...color):color?.isVector3?color:new T.Color(color).convertLinearToSRGB()
 const {m,params}=decal(kit,new T.PlaneGeometry(1,1,160,4),tint,`
  float a=st.x*6.2831853*.5;
  float r=max(.0,params.x+st.y*params.y*.5);
  p=(modelMatrix*vec4(r*sin(a),0.,r*cos(a),1.)).xyz;
 `,`
  float a=(1.-smoothstep(.46,1.,abs(st.y)))*(.58+.42*step(abs(st.x),params.z));
 `)
 return m.finish(s=>{
  m.object.position.set(s.x,0,s.z)
  params.set(s.radius,s.width,s.progress,s.alpha)
 })
}

export function createBurst(kit){
 const m=model(kit),age={value:0},at=new T.Vector3()
 const box=new T.BoxGeometry()
 const debris=new T.InstancedBufferGeometry().copy(box)
 box.dispose()
 debris.instanceCount=36
 const chunks=m.add(debris,{age},`
  uniform float age;
  void main(){
   float id=float(gl_InstanceID);
   float a=id*2.4,b=age*(5.+mod(id,12.));
   vec3 q=position*vec3(.21,.08,.52)*(.4+hash(vec2(id,3.)));
   q.yz=mat2(cos(b),sin(b),-sin(b),cos(b))*q.yz;
   q+=vec3(0.,age*(4.+hash(vec2(id,6.))*9.-9.*age),age*(3.+hash(vec2(id,1.))*9.));
   q.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*q.xz;
   p=(modelMatrix*vec4(q,1.)).xyz;
   ${project}
  }`,`
  void main(){
   vec3 n=normalize(cross(dFdx(p),dFdy(p)));
   gl_FragColor=vec4(haze(vec3(.28,.22,.17)*(.38+max(dot(n,sun),0.))),1.);
  }`)
 cloud(m,52,{age},`
  float theta=id*2.4,t=1.-exp(-age*2.6);
  q=vec3(sin(theta),0.,cos(theta))*(.3+seed.x*6.)*t;
  q.y=t*(.2+seed.y*seed.y*6.)-.42*age;
  r=.36+t*(1.4+seed.z*2.);
  a=.77*(1.-smoothstep(.12,1.85,age));
  c=mix(vec3(.49,.35,.24),vec3(.93,.79,.57),seed.y);
 `,true)
 m.object.visible=false
 return {...m.finish(({ox,oz},dt)=>{
  age.value+=dt
  m.object.position.set(at.x-ox,at.y,at.z-oz)
  if(age.value>=1.85)m.object.visible=false
 }),fire(x,y,z,scale=1,wreckage=true){
  chunks.visible=wreckage
  at.set(x,y,z);age.value=0
  m.object.scale.setScalar(scale)
  m.object.visible=true
 }}
}

// A thumper: a tube on four legs with a weight that climbs it and drops.
// beat runs from 0 to 1 between blows, buried and spent from 0 to 1.
export function createThumper(kit){
 const m=model(kit),burn={value:0}
 const frame=parts(m,burn)
 frame.drum(brass,0,.2,0,1.1,.4)
 frame.drum(iron,0,3.1,0,.3,5.8)
 frame.drum(brass,0,6.1,0,.55,.3)
 for(const side of [-1,1]){
  frame.box(coal,side*.95,1.35,0,.17,3.2,.17,0,0,side*.57)
  frame.box(coal,0,1.35,side*.95,.17,3.2,.17,-side*.57,0,0)
 }
 frame.mesh()
 const weight=parts(m,burn)
 weight.drum(coal,0,0,0,.72,1.5)
 weight.drum(brass,0,.84,0,.8,.18)
 weight.drum(brass,0,-.84,0,.8,.18)
 const hammer=weight.mesh()
 m.object.scale.setScalar(1.5)
 return m.finish(s=>{
  m.object.position.set(s.x,s.y-9.6*s.buried,s.z)
  m.object.rotation.y=s.heading
  // A slow climb, then the drop.
  const up=s.beat<.82?s.beat/.82:1-((s.beat-.82)/.18)**2
  hammer.position.y=1.3+3.6*up*up*(3-2*up)*(1-s.spent)
  burn.value=.55*s.spent
 })
}

// A navigator's casket: a tall ribbed shell of dark bronze with a smooth
// oval window in its face, lit from within by spice gas. It hangs upright
// over the sand. grip, from 0 to 1, brightens the window.
export function createPod(kit){
 const m=model(kit),grip={value:0},age={value:0}
 // A flattened shell, wider at the shoulders than at the foot.
 const outline=[[.02,0],[.95,.05],[1.12,.6],[1.3,5.6],[1.36,6.6],[1.22,7.5],[.9,8.2],[.45,8.7],[.02,8.86]].map(([r,y])=>new T.Vector2(r,y))
 const shell=new T.LatheGeometry(outline,40).scale(1,1,.72)
 shell.computeVertexNormals()
 m.add(shell,{grip,age},`
  varying vec3 local;
  void main(){
   local=position;
   p=(modelMatrix*vec4(position,1.)).xyz;
   v=normalize(mat3(modelMatrix)*normal);
   ${project}
  }`,`
  uniform float grip,age;
  varying vec3 local;
  void main(){
   vec3 n=normalize(v),eye=normalize(cameraPosition-p);
   if(dot(n,eye)<0.)n=-n;
   // Ribs run up the shell and arch over the window.
   vec2 face=vec2(local.x,local.y-6.5);
   float arch=length(face*vec2(1.,.62));
   float window=local.z>0.?1.-smoothstep(.5,.62,length(face*vec2(1.35,.72))):0.;
   float bands=local.y>6.5-arch*.2&&local.z>-.2?arch*9.:atan(local.x,local.z)*13.;
   float rib=abs(fract(bands)-.5)*2.;
   float groove=smoothstep(.0,.3,rib)*(1.-window);
   vec3 bronze=mix(vec3(.2,.115,.07),vec3(.5,.3,.18),groove);
   bronze*=.82+.3*noise(local.xy*vec2(9.,1.3));
   vec3 glass=vec3(.74,.45,.26);
   vec3 albedo=mix(bronze,glass,window);
   float light=max(dot(n,sun),0.);
   vec3 c=albedo*(.42+.2*n.y+1.05*light);
   c+=vec3(1.,.72,.45)*(mix(.16,.55,window)*pow(max(0.,dot(n,normalize(sun+eye))),mix(18.,60.,window))+.12*pow(1.-max(0.,dot(n,eye)),3.));
   lampN=n;lampA=albedo;
   // The gas inside stirs, and flares as the navigator takes hold.
   float gas=window*(.5+.5*noise(local.xy*2.3+vec2(age*.4,-age*.7)));
   vec3 glow=vec3(1.,.42,.1)*gas*(.16+1.1*grip)+vec3(1.,.5,.2)*grip*.25*(1.-groove);
   gl_FragColor=vec4(haze(c)+glow,1.);
  }`)
 return m.finish(s=>{
  m.object.position.set(s.x,s.y+.35*Math.sin(s.time*1.7),s.z)
  m.object.rotation.set(0,s.heading,s.roll,'YXZ')
  grip.value=s.grip;age.value=s.time
 })
}

// A stroke of lightning: a jagged line from the sky to the sand, facing the
// camera. flash runs from 1 as it lands to 0.
export function createBolt(kit){
 const m=model(kit),state={value:new T.Vector2()}
 const mesh=m.add(new T.PlaneGeometry(1,1,1,24),{state},`
  uniform vec2 state;
  varying vec2 st;
  void main(){
   st=uv;
   vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
   p=(modelMatrix*vec4(0.,0.,0.,1.)).xyz+right*position.x*14.+vec3(0.,uv.y*120.,0.);
   ${project}
  }`,`
  uniform vec2 state;
  varying vec2 st;
  void main(){
   float y=st.y*26.+state.y*40.;
   float path=(noise(vec2(y,state.y*9.))-.5)*.5+(noise(vec2(y*3.7,3.))-.5)*.16;
   float d=abs(st.x-.5-path*st.y*(1.-st.y)*4.-path*.25);
   float core=exp(-d*130.)+.35*exp(-d*22.);
   gl_FragColor=vec4(vec3(.86,.9,1.)*core*state.x*2.2,1.);
  }`,2)
 mesh.material.blending=T.AdditiveBlending
 return m.finish(s=>{
  m.object.position.set(s.x,s.y,s.z)
  state.value.set(s.flash,s.seed)
 })
}
