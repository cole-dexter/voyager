// Sphere intersections, lighting and texture lookups are in the camera's
// local frame. This avoids precision loss at distances larger than 10^23 km.
import { funcs } from './gpu.js'

export const skyShader =
  funcs +
  `
in vec2 v;
out vec4 color;
uniform sampler2D sky;
uniform float progress, time, dim, drift, dark;
uniform vec2 frame, shift;

void main(){
  vec2 uv = vec2(v.x,-v.y) * frame / max(frame.x, frame.y*1.36);
  float tilt = -.14 + progress*.04 + sin(time*.034)*.01;
  vec2 q = rot(tilt) * vec2(uv.x,uv.y);
  vec2 t = vec2(.485,.481) + vec2(q.x, q.y*1.333) * (.348+.017*sin(progress*2.2));
  t.x += .073 * sin(progress*.75-1.27) - .030;
  t.y += .063 * cos(progress*.55+.85);
  t += shift*.012 + vec2(drift*.016,0.);
  vec3 milky = texture(sky,t).rgb;
  float exposure = 1.-.87*smoothstep(4.35,5.30,progress);
  float glow = max(0.,1.-length(uv-vec2(.43,-.13))*.85);
  vec3 night = mix(vec3(.006,.012,.028),vec3(.022,.046,.092),glow);
  vec3 light = milky * mix(vec3(.34,.465,.745),vec3(.77,.76,.855),smoothstep(.17,.6,milky.r));
  vec3 result = (night*(.65+.35*exposure)+light*exposure*dim);
  result *= 1.-.38*dot(uv,uv);
  result *= 1.-dark;
  color=vec4(result+(hash(gl_FragCoord.xy)-.5)*.0065,1.);
}`

export const starVertex = `
layout(location=0) in vec3 position;
layout(location=1) in vec3 props;
uniform vec2 frame, shift, focus;
uniform float speed, progress, pixel, time, brightness;
out vec3 tint;
out float flare;
void main(){
  float z = fract(position.z + progress * (.072 + props.z * .06));
  float dist = .83 + z*1.5;
  vec2 q = position.xy * 2.8 / dist;
  q += (shift * .020 + vec2(-.001,.0005)*sin(time*.09)) / dist;
  float m = max(frame.x,frame.y);
  vec2 p = focus * vec2(1.,-1.) / frame * 2. - vec2(1.,-1.) + q*m / frame;
  float flux = (.75 + props.z*.7)*(.935+.065*cos(props.y*5667.+time*(.8+props.z*1.5)));
  float a = smoothstep(0.,.09,z)*(1.-smoothstep(.86,1.,z));
  float b = props.x;
  tint = mix(vec3(.64,.78,1.),vec3(1.,.85,.67),smoothstep(.29,.98,props.y));
  tint *= flux * a * brightness * (.13+.66*b);
  flare = smoothstep(.856,1.,b);
  gl_Position = vec4(p, .995, 1.);
  gl_PointSize = max(1.6,(1.65+2.1*b+flare*11.)*pixel*1.2/dist);
}`
export const starFragment = `
in vec3 tint;
in float flare;
out vec4 color;
void main(){
  vec2 v = (gl_PointCoord-.5)*2.;
  float d = length(v);
  float sharp = exp(-d*d*mix(7.,110.,flare));
  float diffuse = exp(-d*4.)*flare*.52;
  float rays = exp(-min(abs(v.x),abs(v.y))*60.) * diffuse;
  color = vec4(tint * (sharp+diffuse+rays),0.);
}`

export const glowShader =
  funcs +
  `
in vec2 v;
uniform vec3 light;
uniform float spikes, alpha;
out vec4 color;
void main(){
  float r = length(v);
  float a = pow(max(0.,1.-r),3.)/(1.+12.*r);
  a += .74*exp(-44.*r)+1.45*exp(-r*r*4600.);
  a += spikes * (exp(-abs(v.y)*170.)*exp(-abs(v.x)*6.)*.38 + exp(-abs(v.x)*250.)*exp(-abs(v.y)*10.)*.26);
  color = vec4(light*a*alpha,0.);
}`

export const planetShader =
  funcs +
  `
in vec2 v;
uniform sampler2D surfaceMap, clouds, cities;
uniform float spin, tilt, roll, alpha, extend, radius, time, earth;
uniform vec3 light;
out vec4 color;

void main(){
  vec2 xy = v*extend;
  float d = length(xy);
  float h = max(0.,d-1.);
  float a = max(1./radius,.0002);
  vec3 L = normalize(light);
  float az = dot(L.xy, xy/max(.01,d));
  float sun = smoothstep(-.36,.87,az);
  float facing = max(az,0.);
  vec3 halo = mix(vec3(.036,.097,.255), vec3(.143,.414,.92), sun);
  halo += vec3(.26,.33,.39)*pow(facing,5.);
  if(d > 1.+a){
    if (earth < .5) discard;
    vec3 atm = halo * (1.23*exp(-h*181.) + .28*exp(-h*37.) + .075*exp(-h*7.));
    atm += vec3(.09,.15,.22)*exp(-h*5.)*pow(facing,4.);
    color = vec4(atm*alpha,0.);
    return;
  }
  float z = sqrt(max(.0,1.-dot(xy,xy)));
  vec3 n = vec3(xy,z);
  vec3 pn = n;
  pn.xy = rot(roll)*pn.xy;
  pn.yz = rot(-tilt)*pn.yz;
  vec2 uv = sphereUV(pn,spin);
  // Derivatives of unwrapped longitude keep the antimeridian crisp.
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  dx.x -= round(dx.x);
  dy.x -= round(dy.x);
  vec3 albedo = textureGrad(surfaceMap,uv,dx,dy).rgb;
  float nl = dot(n,L);
  float day = smoothstep(-.09,.26,nl);
  vec3 c;
  if(earth > .5) {
    float water = smoothstep(.03,.19,albedo.b - max(albedo.r,albedo.g));
    vec2 cloudUV = uv + vec2(time*.00028,0.);
    float cloudH = textureGrad(clouds,cloudUV,dx,dy).r;
    float cloud = min(1.,pow(max(0.,cloudH-.022),1.08)*1.36);
    vec2 offset = vec2(-L.x,L.y)*.0017;
    float shadow = textureGrad(clouds,cloudUV-offset,dx,dy).r;
    float relief = textureGrad(clouds,cloudUV+offset*.47,dx,dy).r;
    float lightFactor = pow(max(0.,nl),.56);
    vec3 surface = albedo * vec3(.74,.82,.9);
    vec3 ocean = albedo * vec3(.062,.245,.48) + vec3(.005,.026,.034);
    surface = mix(surface,ocean,water);
    surface = mix(surface, vec3(dot(surface,vec3(.27,.55,.18))), .13);
    vec3 haze = vec3(.015,.105,.235) * (.36+.55*water);
    surface = surface * (1.02-.61*shadow) + haze;
    float s = max(0.,dot(reflect(-L,n),vec3(0.,0.,1.)));
    vec3 spec = (.053*pow(s,5.)+.19*pow(s,32.)+.37*pow(s,140.))*vec3(.88,.92,1.);
    surface += water * (1.-.65*shadow) * spec;
    surface = mix(surface,vec3(.915,.972,1.)*(1.13+(cloudH-relief)*.69), cloud);
    c = surface * (lightFactor*.90+.2*day);
    c += vec3(.004,.009,.023)+vec3(.002,.009,.019)*cloudH;
    float city = textureGrad(cities,uv,dx,dy).r;
    float bloom = textureLod(cities,uv,4.7).r;
    float lights = (city*2.45 + bloom*1.63) * (1.-smoothstep(-.18,.09,nl)) * (1.-cloud*.57);
    c += vec3(1.,.59,.248)*lights + vec3(.22,.23,.29)*pow(city,3.)*(1.-day);
    c += vec3(.28,.092,.018) * exp(-abs(nl+.003)*12.) * (.1+cloud);
    float scattering = (1.-z);
    c = mix(c,vec3(.25,.58,1.0), pow(scattering,2.9)*.59*day);
    c += vec3(.076,.31,.75)*pow(scattering,2.25)*(.102+.54*sun);
    c += halo * (.97*pow(scattering,11.) + .38*pow(scattering,4.5)) * (.22+sun*.84);
    c += vec3(.27,.34,.39)*pow(facing,5.)*pow(scattering,2.)*day;
  } else {
    float relief = (albedo.r - textureGrad(surfaceMap,uv+vec2(.0008,.00052),dx,dy).r);
    float gloss = pow(max(0.,nl + .5*relief),.46);
    c = pow(albedo,vec3(1.28))*vec3(1.31,1.26,1.22) * (gloss+.34*day);
    c += albedo * vec3(.042,.069,.113) * (1.-day);
    c += vec3(.04,.086,.13) * pow(1.-z,3.) * (1.-day);
  }
  float mask = 1. - smoothstep(1.-a,1.+a,d);
  c += (hash(gl_FragCoord.xy)-.5)*.009;
  color = vec4(c*alpha, alpha*mask);
  if(earth < .5) color.rgb *= mask;
}
`

// Turbulent stellar atmosphere. The photosphere and its granulation rotate
// together, while the thin corona evolves at a different angular speed.
export const stellarShader =
  funcs +
  `
in vec2 v;
uniform sampler2D surfaceMap, noiseMap;
uniform float spin, tilt, alpha, radius, time, red;
out vec4 color;
float ns(vec2 q){return textureLod(noiseMap, q/256.,0.).r;}
float fractal(vec2 q){
  float v=0.;
  mat2 r = mat2(1.61,1.33,-1.33,1.61);
  for(int i=0;i<5;i++){v += ns(q) * (.51 / exp2(float(i))); q=r*q+vec2(10.,8.);}
  return v;
}
void main(){
  vec2 p=v*2.8;
  float d=length(p);
  float t=time*.052;
  vec3 fire=mix(vec3(1.,.45,.075),vec3(1.,.15,.038),red);
  float soft = max(.002,1./radius);
  float a=max(.0,d-1.);
  vec2 dir=p/max(.01,d);
  vec3 c=fire*(.26*exp(-a*3.15)+.47*exp(-a*13.4)+.3*exp(-a*48.));
  float edge=clamp(1.-smoothstep(1.-soft,1.+soft,d),0.,1.);
  if(d<=1.+soft){
    vec3 n=vec3(p,sqrt(max(.0,1.-d*d)));
    n.xy=rot(.2)*n.xy;
    n.yz=rot(-tilt)*n.yz;
    vec2 uv=sphereUV(n,spin);
    vec2 uv2=uv*vec2(219.,109.) + vec2(.7*t,t);
    float turb=fractal(uv2*.23+t);
    float grains=fractal(uv2*2.5+turb)*.77+.38*fractal(uv2*6.+turb);
    float sun=textureLod(surfaceMap,uv+(turb-.5)*.017,max(.0,log2(280./radius))).r;
    float l=clamp((.59*sun+.4*grains+.19*turb)*1.15,.0,1.22);
    vec3 surf=mix(fire*.65,fire+vec3(.09,.22,.043)*(1.-red*.76),l);
    surf+=mix(vec3(1.,.51,.14),vec3(.94,.305,.097),red)*smoothstep(.69,1.12,l);
    surf+=vec3(.63,.74,.89)*smoothstep(.97,1.34,l);
    surf*=.78+.29*sqrt(max(.0,n.z));
    c=mix(c,surf+fire*exp(-abs(1.-d)*57.)*.44,edge);
  } else if(d<1.53){
    float f=fractal(dir*16.+a*9.+t);
    float plume=fractal((dir*71.+a*37.+t*2.)*rot(.094*f));
    float outer=fractal(dir*6.-t);
    float v1=pow(max(.0,plume*f*5.3-1.23),2.);
    c+=fire*exp(-a*(75.-f*51.))*(plume+.2+.91*v1);
    c+=fire*exp(-a*(27.-outer*20.))*v1*.16;
  }
  color=vec4(c*alpha,edge*alpha);
}`

// Motion-blurred paths of nearby points. Trails have zero length at rest.
export const flightVertex =
  funcs +
  `
uniform vec2 frame, focus;
uniform float travel, velocity, pixel;
out vec2 v;
out vec3 tint;
void main(){
  float i=float(gl_InstanceID);
  float a=hash(vec2(i,17.1))*TAU;
  vec2 dir=vec2(cos(a),sin(a));
  float seed=hash(vec2(83.7,i));
  float z=fract(hash(vec2(i,36.3))+travel*(.273+.12*seed));
  float d=(.119+.16*seed)/(.04+z);
  float fade=smoothstep(.0,.14,z)*(1.-smoothstep(.63,1.,z));
  vec2 p = dir * d * min(frame.x,frame.y);
  v=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;
  float speed=abs(velocity);
  float len=length(p)*(.03+.178*seed)*speed;
  vec2 offset=p+dir*v.x*(len+1.)+vec2(-dir.y,dir.x)*v.y*(.8+.69*seed)*pixel;
  vec2 center=focus/frame*2.-1.;
  gl_Position=vec4(center*vec2(1.,-1.)+offset*2./frame,.994,1.);
  tint=mix(vec3(.46,.63,1.),vec3(1.,.83,.69),smoothstep(.63,1.,seed));
  tint*=fade*(.07+.45*seed)*min(1.,speed*2.1);
}`
export const flightFragment = `
in vec2 v;
in vec3 tint;
out vec4 color;
void main(){
  float flux=exp(-v.y*v.y*3.9-v.x*v.x*3.8);
  color=vec4(flux*tint,0.);
}`

export const gasShader =
  funcs +
  `
in vec2 v;
uniform sampler2D surfaceMap, rings;
uniform float ringed, span, roll, tilt, spin, alpha, radius;
uniform vec3 light;
out vec4 color;

vec4 ringTex(float rd){
  float t=(rd-1.125)/1.201;
  if(t<0. || t>1.) return vec4(0.);
  vec4 ring=textureLod(rings,vec2(t,.5),max(0.,log2(127./max(1.,abs(sin(tilt))*radius))));
  return vec4(ring.rgb*1.43,pow(ring.a,.58));
}
void main(){
  vec2 p=rot(-roll)*v*span;
  vec3 L=normalize(light);
  L.xy=rot(-roll)*L.xy;
  float d=length(p);
  float mask=1.-smoothstep(1.-.72/radius,1.+.72/radius,d);
  float z=sqrt(max(0.,1.-d*d));
  vec3 n=vec3(p,z);
  vec3 axis=vec3(0.,cos(tilt),sin(tilt));
  vec3 local=n;
  local.yz=rot(-tilt)*local.yz;
  float nl=dot(n,L);
  float diff=pow(max(0.,nl),.59);
  vec2 uv=sphereUV(local,spin);
  vec3 texel=textureLod(surfaceMap,uv,max(.0,log2(302./radius))).rgb;
  vec3 body=pow(texel,vec3(1.14)) * (diff*.95+.16*smoothstep(-.02,.19,nl));
  body+=texel*vec3(.025,.041,.077);
  body+=mix(vec3(.39,.65,1.),vec3(1.,.77,.61),smoothstep(.0,.5,nl))*
    (.09+.36*diff)*pow(1.-z,3.5);
  if(ringed>.5) {
    float dotL=dot(L,axis);
    float along=-dot(n,axis)/dotL;
    vec3 castPt=n+along*L;
    if (along>.0) body*=1.-.81*ringTex(length(castPt)).a;
    vec3 crossing=vec3(p,-p.y*axis.y/axis.z);
    float rd=length(crossing);
    vec4 sampleRing=ringTex(rd);
    float closest=max(.0,-dot(crossing,L));
    float shadow=length(crossing+L*closest);
    vec3 ring=sampleRing.rgb*(.095+smoothstep(.978,1.015,shadow)*.95);
    ring*=vec3(1.13,1.075,.91);
    if (crossing.z>z || mask<.5) {
      body=mix(body*mask,ring,sampleRing.a);
      mask=max(sampleRing.a,mask);
    } else body*=mask;
  } else body*=mask;
  color=vec4(body*alpha,mask*alpha);
}`
