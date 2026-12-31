import * as T from 'three'
// Night, the rider's head torch and its beam. Every material shares these
// uniforms. night and torch run from 0 to 1 so both can fade in.
export const nightUniforms={
 night:{value:0},torch:{value:0},
 torchAt:{value:new T.Vector3(0,5,0)},torchAim:{value:new T.Vector3(0,0,-1)}
}
// Needs the sun uniform, which is the moon at night, so the shadows stay.
export const nightShader=`
uniform float night,torch;
uniform vec3 torchAt,torchAim;
const vec3 torchTint=vec3(1.,.9,.71),nightAir=vec3(.041,.052,.079);
// Moonlight keeps the shading of the day, drained of colour and turned blue.
vec3 moonlit(vec3 c){
 return mix(vec3(dot(c,vec3(.3,.55,.15))),c,.3)*vec3(.2,.26,.4);
}
vec3 skyNight(vec3 d){
 float l=max(0.,dot(d,sun));
 vec3 c=mix(nightAir,vec3(.008,.013,.032),1.-exp(-max(d.y,0.)*3.2));
 return c+vec3(.05,.06,.08)*pow(l,10.)+vec3(.14,.16,.2)*pow(l,160.)+vec3(.82,.86,.9)*smoothstep(.99962,.9998,l);
}
// What the torch adds to a surface at q. n is zero where the normal is unknown.
vec3 torchLight(vec3 q,vec3 n,vec3 albedo){
 vec3 l=q-torchAt;
 float r=length(l);l/=r;
 float cone=smoothstep(.8,.955,dot(l,torchAim));
 float reach=(1.-smoothstep(85.,125.,r))/(1.+r*r*.0036);
 float facing=dot(n,n)>0.?mix(.2,1.,max(0.,dot(n,-l))):.55;
 return albedo*torchTint*torch*(2.1*cone*reach*facing+.2*exp(-r*.24));
}
// Dust in the air shows the beam. Take the point on the line of sight to q
// that passes closest to the axis of the beam, and how long the line stays inside.
vec3 torchBeam(vec3 q){
 vec3 d=q-cameraPosition,w=cameraPosition-torchAt;
 float far=length(d);d/=far;
 float along=dot(d,torchAim),skew=max(1.-along*along,.0004);
 float t=clamp((along*dot(torchAim,w)-dot(d,w))/skew,0.,far);
 vec3 l=cameraPosition+d*t-torchAt;
 float r=length(l);
 float cone=smoothstep(.87,.985,dot(l/max(r,.001),torchAim));
 float reach=smoothstep(.4,5.,r)*(1.-smoothstep(60.,110.,r))/(1.+r*r*.007);
 float inside=min(min(r*.5/max(sqrt(skew),.16),far),min(14.,r*1.5));
 // Looking along the beam from behind, the lit ground is what shows.
 return torchTint*torch*cone*reach*inside*smoothstep(.12,.6,skew)*.045;
}
// c is the colour by day and veil how much of it the air hides.
vec3 nightHaze(vec3 c,vec3 q,vec3 n,vec3 albedo,vec3 air,float veil){
 vec3 lit=moonlit(c);
 if(torch>0.)lit+=torchLight(q,n,albedo.r<0.?c*(1.1/(dot(c,vec3(.333))+.3)):albedo);
 lit=mix(lit,air,veil);
 if(torch>0.)lit+=torchBeam(q);
 return lit;
}
`
