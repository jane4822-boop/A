import * as T from 'three';

export const air = `
vec3 airLight(vec3 d,vec3 sun,vec3 tint,float night){
 float y=sqrt(clamp(d.y,0.,1.));
 float mu=clamp(dot(d,sun),0.,1.);
 float dusk=1.-smoothstep(.01,.38,sun.y);
 vec3 horizon=mix(vec3(.54,.76,.95),vec3(1.,.38,.18),dusk);
 vec3 sky=mix(horizon,mix(vec3(.065,.29,.72),vec3(.075,.095,.31),dusk),y);
 sky+=tint*(.22*pow(mu,5.)+1.4*pow(mu,90.));
 return mix(sky,mix(vec3(.028,.055,.12),vec3(.002,.006,.025),y),night);
}`;

const noise = `
float bayHash(vec2 p){
 vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
 q+=dot(q,q.yzx+33.33);
 return fract((q.x+q.y)*q.z);
}`;
const facade = `
vec3 bayWall(vec3 base,vec3 P,vec3 N){
 vec3 V=normalize(cameraPosition-P);
 vec2 uv=bayGrid;
 vec2 fw=max(fwidth(uv),vec2(.0001));
 float detail=1.-smoothstep(.18,.85,max(fw.x,fw.y));
 if(abs(N.y)>.7) return base;
 vec3 R=reflect(-V,N);
 vec3 env=airLight(R,uRPFogSunDir,uRPFogSunColor,bayNight);
 float F=.13+.87*pow(1.-clamp(dot(N,V),0.,1.),4.);
 float sun=pow(max(0.,dot(R,uRPFogSunDir)),390.)*(1.-bayNight);
 vec3 glass=env*F+uRPFogSunColor*sun*3.;
 float daylight=smoothstep(.22,.72,uRPFogSunDir.y)*(1.-bayNight);
 vec3 farWall=base*.59+glass*mix(vec3(.41),vec3(.095,.15,.26),daylight)+vec3(.055,.037,.018)*bayNight;
 if(detail<=0.)return farWall;
 vec2 q=fract(uv),edge=min(q,1.-q);
 float seed=bayHash(floor(uv)+baySeed);
 vec2 slope=-vec2(dot(V,vec3(N.z,0.,-N.x)),V.y)*vec2(1.35,1.)/max(.09,dot(N,V));
 vec2 hit=(step(vec2(0.),slope)-q)/(slope+vec2(.00001));
 float depth=min(.84,min(abs(hit.x),abs(hit.y)));
 vec2 room=q+slope*depth;
 float wall=depth<.839?.46:1.;
 float blind=step(.87-.55*seed,room.y)*(.42+.21*cos(62.83*room.y)*detail);
 float curtain=smoothstep(.29,.49,abs(room.x-.5))*(.4+.2*cos(room.x*44.));
 vec3 lamp=mix(vec3(1.,.55,.24),vec3(.58,.82,1.),step(.81,seed));
 vec3 inside=vec3(.015,.026,.042)+lamp*bayLights*step(.76,seed)*(.46+smoothstep(.89,.99,room.y));
 glass+=inside*wall*(1.-blind)*(1.-curtain)*(1.-F);
 vec2 pane=smoothstep(vec2(.026,.105)-fw*.5,vec2(.026,.105)+fw*.5,edge);
 float fin=1.-smoothstep(.012,.024+fw.x,edge.x);
 return mix(farWall,mix(base*.76,glass,pane.x*pane.y)+base*fin*.95,detail);
}`;
const pavement = `
void baySurface(inout vec3 albedo,inout vec3 n,inout float rough){
 vec2 p=vRPFogWorldPos.xz;
 float px=length(fwidth(p));
 float grain=(bayHash(floor(p*33.))-.5)*(1.-smoothstep(.025,.12,px));
 float seams=0.;
 #ifdef BAY_DECK
 vec2 joint=abs(fract(p/4.+.5)-.5)*4.;
 seams=(1.-smoothstep(.008,.018+px,min(joint.x,joint.y)))*(1.-smoothstep(.05,.8,px));
 albedo*=.68-.28*seams;
 #else
 float x=abs(bayGrid.x-.5),aa=max(fwidth(bayGrid.x),.0001);
 float stripe=1.-smoothstep(.004,.008+aa,x);
 float sideLine=1.-smoothstep(.004,.009+aa,abs(x-.445));
 float dash=1.-smoothstep(.19,.21+fwidth(bayGrid.y),abs(fract(bayGrid.y*2.)-.5));
 albedo=mix(albedo*.235,vec3(.81,.78,.64),max(sideLine,stripe*dash)*(1.-smoothstep(.014,.08,aa)));
 #endif
 float wet=bayWet*(.65+.35*sin(p.x*.64+sin(p.y*.7)))*(1.-.4*seams);
 albedo*=1.+grain*.42-wet*.36;
 rough=mix(.84,.135,clamp(wet*1.32,0.,1.));
 n=normalize(n+mat3(viewMatrix)*vec3(grain,0.,grain*.6)*.105);
}`;

// Preserve standard lighting, environment maps and the existing height fog hook.
export function surfaces(world,pipeline){
 const u=pipeline.fog.uniforms;
 u.bayNight={value:0};u.bayLights={value:0};u.bayWet={value:0};
 for(const [key,m] of Object.entries(world.materials)){
  if(!m||!['buildings','roads','bridge'].includes(key))continue;
  const wall=key==='buildings',deck=key==='bridge';
  m.customProgramCacheKey=()=> 'bay3-'+key;
  const prior=m.onBeforeCompile;
  m.onBeforeCompile=function(s,r){
   prior.call(this,s,r);
   Object.assign(s.uniforms,u);
   const vars='varying vec2 bayGrid; varying vec2 baySeed;\n';
   s.vertexShader=vars+s.vertexShader.replace('#include <project_vertex>',`
    #include <project_vertex>
    ${wall?`
     vec3 bayN=normalize(mat3(instanceMatrix)*normal);
     vec3 offset=mat3(instanceMatrix)*position;
     bayGrid=vec2(dot(offset,vec3(bayN.z,0.,-bayN.x))/2.35,(offset.y-8.)/3.24);
     baySeed=floor(instanceMatrix[3].xz);
    `:'bayGrid=uv;baySeed=vec2(0.);'}`);
   s.fragmentShader=vars+(deck?'#define BAY_DECK\n':'')+s.fragmentShader.replace('void main()',noise+(wall?facade:pavement)+'\nvoid main()');
   if(wall)s.fragmentShader=s.fragmentShader.replace(/#include <(opaque|output)_fragment>/,`
    outgoingLight=bayWall(outgoingLight,vRPFogWorldPos,normalize(transpose(mat3(viewMatrix))*normal));
    $&`);
   else s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>',`
    #include <normal_fragment_maps>
    baySurface(diffuseColor.rgb,normal,roughnessFactor);`);
  };
 }
}

const ocean=`
in vec3 P;
out vec4 result;
uniform sampler2D bayMirror;
uniform mat4 mirrorVP;
uniform vec3 uRPFogSunDir,uRPFogSunColor;
uniform float bayNight,seconds,mirrorOn,uRPFogDensity;
${air}
vec2 wave(vec2 p,vec2 k,float omega){
 float phase=dot(p,k)+omega*seconds;
 return normalize(k)*cos(phase)*(1.-smoothstep(.65,3.,fwidth(phase)));
}
void main(){
 vec2 p=P.xz;
 float footprint=max(length(dFdx(p)),length(dFdy(p)));
 float range=length(cameraPosition-P);
 float noon=smoothstep(.22,.72,uRPFogSunDir.y)*(1.-bayNight);
 vec2 swell=wave(p,vec2(.22,.14),1.2)+wave(p,vec2(-.12,.37),1.6);
 vec2 chop=wave(p,vec2(1.7,-2.1),3.4)+wave(p,vec2(3.7,.84),-4.1);
 vec2 capillary=wave(p,vec2(13.,8.),9.)+wave(p,vec2(-21.,27.),-13.);
 vec2 slope=(.034*swell+.046*chop+.023*capillary)*(1.-smoothstep(1.,6.,footprint));
 vec3 N=normalize(vec3(slope.x,1.,slope.y));
 vec3 V=normalize(cameraPosition-P),R=reflect(-V,N);
 vec3 sky=airLight(R,uRPFogSunDir,uRPFogSunColor,bayNight);
 vec4 clip=mirrorVP*vec4(P,1.);
 vec2 st=.5+.5*clip.xy/max(.01,clip.w)+slope*vec2(.105,.19);
 vec2 edge=min(st,1.-st);
 float valid=mirrorOn*step(.01,clip.w)*smoothstep(0.,.065,min(edge.x,edge.y));
 vec3 reflected=sky;
 if(valid>.001) reflected=mix(sky,texture(bayMirror,st).rgb,valid*.94);
 vec3 filtered=min(reflected*vec3(.055,.103,.23),vec3(.19,.32,.64));
 filtered=mix(filtered,vec3(.011,.035,.094),smoothstep(450.,2100.,range)*.94);
 vec3 reflection=mix(reflected,filtered,noon);
 float F=.0204+.9796*pow(1.-clamp(dot(N,V),0.,1.),5.);
 float spec=clamp(dot(R,uRPFogSunDir),0.,1.);
 float fine=(1.-smoothstep(.00045,.006,fwidth(spec)))*(1.-smoothstep(.18,2.,footprint));
 vec3 glitter=uRPFogSunColor*(.38*pow(spec,54.)+fine*5.*pow(spec,780.))*(1.-bayNight);
 vec3 deep=mix(vec3(.016,.119,.209),vec3(.001,.009,.023),bayNight);
 deep=mix(deep,vec3(.013,.034,.091),noon*smoothstep(90.,1800.,range));
 vec3 c=mix(deep*(1.+slope.y*2.),reflection,max(.34,F))+glitter;
 float farSea=smoothstep(8000.,34000.,range);
 vec3 haze=mix(airLight(-V,uRPFogSunDir,uRPFogSunColor,bayNight),vec3(.038,.094,.224),noon);
 float fog=mix(1.-exp(-range*uRPFogDensity),.025+.97*farSea,noon);
 result=vec4(mix(c,haze,fog),1.);
}`;

export class Coast {
 constructor(world,rp){
  surfaces(world,rp);
  this.rp=rp;
  const sea=this.sea=world.root.getObjectByName('sea');
  this.cam=new T.PerspectiveCamera();
  this.cam.layers.set(2);
  // Reflect only skyline, bridge and sky. Dynamic traffic stays in the main pass.
  world.root.getObjectByName('buildings').layers.enable(2);
  world.root.getObjectByName('bridge')?.traverse(o=>o.layers.enable(2));
  rp.sun.group.traverse(o=>o.layers.enable(2));
  rp.sky.mesh.layers.enable(2);
  this.rt=new T.WebGLRenderTarget(1,1,{type:rp.tonemap.target.texture.type});
  const u=this.u={...rp.fog.uniforms,seconds:{value:0},mirrorVP:{value:new T.Matrix4()},
   bayMirror:{value:this.rt.texture},mirrorOn:{value:0}};
  sea.material.normalMap?.dispose();
  sea.material.dispose();
  world.materials.sea=sea.material=new T.ShaderMaterial({
   glslVersion:T.GLSL3,uniforms:u,fragmentShader:ocean,
   vertexShader:`out vec3 P;
    void main(){vec4 w=modelMatrix*vec4(position,1.);P=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`
  });
  this.frame=0;
  this.plane=[new T.Plane(new T.Vector3(0,1,0),-sea.position.y)];
  this.dir=new T.Vector3();
 }
 invalidate(){
  this.frame=0;
  this.u.mirrorOn.value=0;
  this.u.mirrorVP.value.identity();
 }
 draw(level){
  const {renderer:r,scene,camera:c,sun,tonemap,sky,fog}=this.rp;
  const {u,cam:m,rt}=this,p=sun.params;

  u.bayNight.value=p.nightMix;
  u.bayLights.value=p.emissive;
  u.bayWet.value=.28+.55*Math.min(p.emissive,1);
  tonemap.uniforms.bayNight.value=p.nightMix;
  if(!level||c.position.y<=this.sea.position.y||c.position.y>550){
   this.invalidate();
   return;
  }
  const stride=level===2?2:p.nightMix>.5?4:5;
  if(this.frame++%stride)return;
  const w=Math.min(level===2?512:320,Math.ceil(tonemap.width*.5));
  rt.setSize(w,Math.max(1,Math.round(w/c.aspect)));
  c.getWorldDirection(this.dir);
  m.position.copy(c.position);
  m.position.y=2*this.sea.position.y-c.position.y;
  this.dir.y*=-1;
  m.up.set(0,1,0).applyQuaternion(c.quaternion);
  m.up.y*=-1;
  m.lookAt(this.dir.add(m.position));
  m.projectionMatrix.copy(c.projectionMatrix);
  m.projectionMatrixInverse.copy(c.projectionMatrixInverse);
  m.updateMatrixWorld();
  u.mirrorVP.value.multiplyMatrices(m.projectionMatrix,m.matrixWorldInverse);
  const old=r.clippingPlanes,previous=r.getRenderTarget();
  try{
   r.clippingPlanes=this.plane;
   fog.setCamera(m);sky.followCamera(m);
   r.setRenderTarget(rt);r.render(scene,m);u.mirrorOn.value=1;
  }finally{
   r.clippingPlanes=old;fog.setCamera(c);sky.followCamera(c);r.setRenderTarget(previous);
  }
 }
 dispose(){this.rt.dispose();this.sea.material.dispose()}
}
