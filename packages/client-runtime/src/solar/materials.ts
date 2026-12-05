import {
  AdditiveBlending,
  BackSide,
  Color,
  DoubleSide,
  EquirectangularReflectionMapping,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type WebGLRenderer,
} from "three";
import type { FlightWorld } from "../solarChart.ts";

export const noise = /* glsl */ `
float hash(vec3 p) {
  p = fract(p * .3183099 + vec3(.11,.23,.47)); p *= 17.;
  return fract(p.x*p.y*p.z*(p.x+p.y+p.z));
}
float noise3(vec3 p) {
  vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1)),f.x),f.y),f.z);
}
const mat3 twist = mat3(.00,.80,.60, -.80,.36,-.48, -.60,-.48,.64);
float fbm(vec3 p) {
  float v=0., a=.516;
  float footprint=length(fwidth(p));
  for(int i=0;i<5;i++){v+=a*mix(noise3(p),.5,smoothstep(.35,1.35,footprint));p=twist*p*2.08+5.73;footprint*=2.08;a*=.49;}
  return v;
}`;
const finish = /* glsl */ `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;
const vertex = /* glsl */ `
varying vec2 vMap; varying vec3 vLocal; varying vec3 vPosition; varying vec3 vNormal;
void main(){vMap=uv;vLocal=position;vPosition=(modelMatrix*vec4(position,1.)).xyz;
 vNormal=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*vec4(vPosition,1.);}`;

export function planetMaterial(
  world: FlightWorld,
  sun: Vector3,
  ringNormal: Vector3,
  sites: Vector4[],
  map: WebGLRenderTarget,
) {
  return new ShaderMaterial({
    uniforms: {
      uPaint: { value: map.textures[0] },
      uGeography: { value: map.textures[1] },
      uSun: { value: sun },
      uRing: { value: world.ringed },
      uEmphasis: { value: world.emphasized ? 1 : 0.42 },
      uRingNormal: { value: ringNormal },
      uSites: { value: sites },
    },
    vertexShader: vertex,
    fragmentShader: /* glsl */ `
      varying vec2 vMap; varying vec3 vLocal,vPosition,vNormal;
      uniform sampler2D uPaint,uGeography;uniform vec3 uSun,uRingNormal;uniform bool uRing;uniform float uEmphasis;
      uniform vec4 uSites[9];
      void main(){
        vec3 n=normalize(vLocal),v=normalize(cameraPosition-vPosition),l=uSun;
        vec4 geo=texture2D(uGeography,vMap);vec3 east=normalize(vec3(n.z+.00001,0.,-n.x)),north=cross(n,east);
        vec2 shift=vec2(dot(l,east)/max(.18,length(n.xz)),dot(l,north));
        float cloud=geo.g,cloudShadow=texture2D(uGeography,vMap+shift*.0028).g;
        vec3 base=mix(texture2D(uPaint,vMap).rgb*(1.-.43*cloudShadow),vec3(.81,.85,.85),cloud);
        vec3 relief=n*(1.+geo.b*.009+cloud*.003);
        vec3 N=normalize(cross(dFdx(relief),dFdy(relief))+.00000001*n);
        float nl=dot(n,l),diffuse=max(0.,nl+.46*clamp(dot(N,l)-nl,-.16,.16));
        float shadow=1.;
        if(uRing){float den=dot(l,uRingNormal);if(abs(den)>.015){float t=-dot(n,uRingNormal)/den;
          float r=length(n+t*l);if(t>0.)shadow=1.-.54*smoothstep(1.24,1.36,r)*(1.-smoothstep(1.83,1.99,r));}}
        vec3 day=base*(vec3(.047,.073,.114)+vec3(1.40,1.29,1.12)*diffuse*shadow);
        float spec=pow(max(0.,dot(n,normalize(l+v))),76.)*(1.-geo.r)*(1.-cloud);
        day+=vec3(1.45,1.21,.84)*spec*shadow*smoothstep(-.05,.1,nl);
        float sites=0.;for(int i=0;i<9;i++) sites=max(sites,uSites[i].w*smoothstep(.88,.998,dot(n,uSites[i].xyz)));
        day+=vec3(1.37,.64,.20)*sites*geo.a*(1.-smoothstep(-.33,.23,nl))*(1.-cloud);
        float edge=pow(1.-max(0.,dot(normalize(vNormal),v)),3.1);
        vec3 air=mix(vec3(.051,.28,.59),vec3(.64,.39,.23),1.-smoothstep(-.12,.26,nl));
        day+=air*edge*(.23+1.7*smoothstep(-.32,.56,nl));
        gl_FragColor=vec4(day*uEmphasis,1.);${finish}
      }`,
  });
}

export function atmosphere(sun: Vector3) {
  return new ShaderMaterial({
    uniforms: { uSun: { value: sun } },
    vertexShader: vertex,
    transparent: true,
    depthWrite: false,
    side: BackSide,
    blending: AdditiveBlending,
    fragmentShader: /* glsl */ `varying vec3 vPosition,vNormal;uniform vec3 uSun;
    void main(){vec3 n=normalize(vNormal);float mu=abs(dot(n,normalize(cameraPosition-vPosition)));
      float day=dot(n,uSun);float glow=pow(clamp(mu*3.8,0.,1.),2.5)*smoothstep(-.48,.72,day);
      gl_FragColor=vec4(mix(vec3(.10,.43,1.),vec3(.92,.56,.27),1.-smoothstep(-.16,.19,day)),glow*.84);${finish}}`,
  });
}

export function ringMaterial(world: FlightWorld, sun: Vector3) {
  return new ShaderMaterial({
    uniforms: {
      uSun: { value: sun },
      uSeed: { value: world.seed % 43 },
      uTint: { value: new Color(world.tint) },
    },
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    vertexShader: vertex,
    fragmentShader: /* glsl */ `varying vec3 vLocal;uniform vec3 uSun,uTint;uniform float uSeed;
    ${noise}
    void main(){float r=length(vLocal.xy);float t=(r-1.24)/.78;
      float grain=mix(noise3(vec3(r*191.,uSeed,0.)),.5,smoothstep(.36,1.4,fwidth(r)*191.));float band=fbm(vec3(t*17.,.12,uSeed));
      float density=(.28+.58*band+.17*grain)*smoothstep(0.,.09,t)*(1.-smoothstep(.86,1.,t));
      density*=.21+.79*smoothstep(.005,.021,abs(t-.61));density*=.50+.50*smoothstep(.002,.006,abs(t-.84));
      float b=dot(vLocal,uSun);float sh=b<0.?smoothstep(.94,1.07,length(vLocal-b*uSun)):1.;
      vec3 dust=mix(vec3(.33,.26,.23),vec3(.87,.75,.57)+.24*uTint,band)*(.55+.55*grain)*mix(.16,1.16,sh);
      gl_FragColor=vec4(dust,density);${finish}}`,
  });
}

export function photosphere() {
  return new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: /* glsl */ `varying vec3 vLocal,vPosition,vNormal;
    ${noise}
    void main(){vec3 n=normalize(vLocal);float f=fbm(n*8.+fbm(n*18.)*2.4);float cells=abs(noise3(n*65.)-.5);
      vec3 c=mix(vec3(1.62,.38,.07),vec3(4.3,2.15,.83),smoothstep(.21,.76,f+cells*.07));
      float edge=pow(1.-max(0.,dot(normalize(vNormal),normalize(cameraPosition-vPosition))),3.);
      gl_FragColor=vec4(c+edge*vec3(2.2,1.45,.42),1.);${finish}}`,
  });
}
export function corona() {
  return new ShaderMaterial({
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    vertexShader: /* glsl */ `varying vec2 vUv;void main(){vUv=uv*2.-1.;vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);p.xy+=position.xy;gl_Position=projectionMatrix*p;}`,
    fragmentShader: /* glsl */ `varying vec2 vUv;void main(){float r=length(vUv);float a=atan(vUv.y,vUv.x);
      float flares=.82+.18*sin(9.*a+sin(7.*a))*sin(16.*a+2.);
      float core=exp(-22.*max(0.,r-.123))*flares;float haze=.74*exp(-5.4*r)*(1.-smoothstep(.53,1.,r));
      float streak=exp(-136.*abs(vUv.y))*exp(-5.*abs(vUv.x))*(1.-smoothstep(.70,1.,r));
      gl_FragColor=vec4(vec3(1.,.51,.19)*core+vec3(.79,.25,.065)*haze+.31*vec3(1.,.72,.39)*streak,1.);${finish}}`,
  });
}

/** Bake the distant dust once; orbiting the camera should not re-evaluate fractal noise over the whole viewport. */
export function bakeSky(renderer: WebGLRenderer) {
  const target = new WebGLRenderTarget(1536, 768, { depthBuffer: false });
  const plane = new PlaneGeometry(2, 2);
  const shader = new ShaderMaterial({
    vertexShader: `varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: /* glsl */ `varying vec2 st;${noise}
    void main(){float phi=st.x*6.283185,theta=st.y*3.141593;
      vec3 d=vec3(-cos(phi)*sin(theta),-cos(theta),sin(phi)*sin(theta));
      float wisps=fbm(d*4.+vec3(4.,8.,3.));float grain=fbm(d*18.+wisps*2.3);
      float b=dot(d,normalize(vec3(.39,.91,-.21)))+.23*(wisps-.49);
      float lane=exp(-8.*abs(b)),core=exp(-16.*abs(b-.085));
      float dust=fbm(d*8.+vec3(wisps*3.,.24,7.));
      vec3 gas=mix(vec3(.034,.12,.19),vec3(.27,.115,.076),smoothstep(.39,.60,wisps));
      vec3 c=vec3(.002,.005,.014)+gas*(.15+lane*1.45)*pow(dust,2.)+vec3(.085,.14,.21)*core*grain;
      float filaments=fbm(d*36.+vec3(dust*3.,grain,0.));
      c*=.81+.35*filaments;
      c+=vec3(.09,.12,.19)*lane*smoothstep(.55,.74,filaments)*smoothstep(.4,.60,grain);
      c*=1.-.82*exp(-40.*abs(b+.02+grain*.07))*smoothstep(.32,.54,dust);
      gl_FragColor=vec4(c,1.);}`,
  });
  const scene = new Scene();
  scene.add(new Mesh(plane, shader));
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  // The PBR hulls only need a small reflection probe, not a prefiltered copy of the full sky.
  const probe = renderer.extensions.has("EXT_color_buffer_float")
    ? new WebGLRenderTarget(128, 64, { depthBuffer: false })
    : null;
  if (probe) {
    renderer.setRenderTarget(probe);
    renderer.render(scene, camera);
    probe.texture.mapping = EquirectangularReflectionMapping;
  }
  renderer.setRenderTarget(null);
  plane.dispose();
  shader.dispose();
  return {
    target,
    probe,
    material: new MeshBasicMaterial({ map: target.texture, side: BackSide, depthWrite: false }),
  };
}
