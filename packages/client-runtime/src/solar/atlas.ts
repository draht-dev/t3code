import {
  Color,
  GLSL3,
  LinearMipmapLinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  WebGLRenderTarget,
  type WebGLRenderer,
} from "three";
import type { FlightPlan, FlightWorld } from "../solarChart.ts";
import { noise } from "./materials.ts";

/** Albedo and geography share a bake. Camera motion samples the mipmaps, not the terrain generator. */
export function createSurfaceAtlas(renderer: WebGLRenderer) {
  const plane = new PlaneGeometry(2, 2),
    camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1),
    scene = new Scene();
  const shader = new ShaderMaterial({
    glslVersion: GLSL3,
    toneMapped: false,
    uniforms: { uTint: { value: new Color() }, uSeed: { value: 0 }, uGas: { value: false } },
    vertexShader: `out vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: /* glsl */ `in vec2 st;uniform vec3 uTint;uniform float uSeed;uniform bool uGas;
    layout(location=0) out vec4 paint;layout(location=1) out vec4 geography;
    ${noise}
    void main(){
      float phi=st.x*6.2831853,theta=st.y*3.1415927;
      vec3 n=vec3(-cos(phi)*sin(theta),-cos(theta),sin(phi)*sin(theta));
      vec3 p=n*2.45+vec3(uSeed,.37,-.7);
      float warp=fbm(p*1.14),h=fbm(p*1.38+1.9*warp),micro=fbm(p*13.7);
      float relief=1.-abs(noise3(p*15.+warp*4.)*2.-1.);
      float land=smoothstep(.47,.495,h),ice=smoothstep(.81,.985,abs(n.y)+h*.13);
      vec3 ocean=mix(vec3(.006,.026,.057),vec3(.024,.23,.29),smoothstep(.33,.47,h));
      vec3 ground=mix(vec3(.075,.064,.045)+uTint*.30,vec3(.37,.29,.19)+uTint*.29,smoothstep(.43,.64,h));
      ground*=.52+.76*micro+.25*relief;
      ground=mix(ground,vec3(.46,.51,.51),smoothstep(.57,.72,h+.052*relief));
      vec3 base=mix(mix(ocean,ground,land),vec3(.69,.78,.80)*(.53+.65*micro),ice);
      float shelf=smoothstep(.425,.47,h)*(1.-smoothstep(.471,.495,h));
      base+=vec3(.025,.112,.107)*shelf*(1.-ice)*(.45+.55*relief);
      float ridge=pow(relief,5.)*smoothstep(.515,.65,h);
      base+=vec3(.15,.115,.074)*ridge*land*(1.-ice);
      vec3 wind=vec3(warp,fbm(n*2.7+uSeed),fbm(n.zxy*3.6+uSeed+2.));
      vec3 weather=n*6.8+wind*3.8+vec3(uSeed,0.,1.);
      float clouds=fbm(weather+vec3(.8*wind.y,1.6*wind.z,0.));
      float filaments=fbm(weather*vec3(3.3,9.,5.)+3.*wind);
      float cloud=smoothstep(.50,.705,clouds+.079*(filaments-.5))*(.30+.83*filaments);
      if(uGas){
        float shear=fbm(vec3(n.x*6.,n.y*18.,n.z*6.)+wind);
        float jets=n.y+.058*sin(6.*n.x+4.*n.z+warp*5.)+.085*(shear-.5);
        float belts=.5+.5*sin(jets*29.+4.*warp);
        float ribbons=.5+.5*sin(jets*97.+14.*warp+6.*filaments);
        float bands=smoothstep(.15,.83,.68*belts+.22*ribbons+.10*shear);
        base=mix(uTint*.30+vec3(.093,.084,.071),uTint*.76+vec3(.31,.22,.17),bands);
        vec3 stormCenter=normalize(vec3(cos(uSeed),-.24,sin(uSeed)));
        vec2 storm=vec2(dot(n,vec3(-sin(uSeed),0.,cos(uSeed)))*1.7,(n.y-stormCenter.y)*4.7);
        float eye=length(storm);
        float swirl=.5+.5*sin(26.*eye-2.*atan(storm.y,storm.x)+4.*warp);
        base=mix(base,uTint*.52+vec3(.31,.17,.10)*(.45+swirl),(1.-smoothstep(.12,.72,eye))*max(0.,dot(n,stormCenter)));
        base*=.69+.67*micro;cloud*=.38;land=1.;
      }
      float hubs=smoothstep(.57,.81,noise3(n*243.+uSeed))*smoothstep(.40,.58,micro);
      float roads=exp(-52.*abs(noise3(n*54.+warp)-.49))*smoothstep(.45,.58,micro);
      paint=vec4(base,1.);geography=vec4(max(land,ice),cloud,land*(h+.17*micro+.11*relief),clamp(hubs+.42*roads,0.,1.));
    }`,
  });
  scene.add(new Mesh(plane, shader));
  const entries = new Map<string, WebGLRenderTarget>();
  return {
    trim(plan: FlightPlan) {
      for (const [key, map] of entries)
        if (!plan.worlds.some((w) => w.key === key) || (map.width > 384 && key !== plan.focus)) {
          map.dispose();
          entries.delete(key);
        }
    },
    surface(world: FlightWorld, focused: boolean) {
      const width = focused ? (renderer.domElement.clientWidth < 540 ? 1024 : 1536) : 384;
      let map = entries.get(world.key);
      if (map?.width === width) return map;
      if (!map) {
        map = new WebGLRenderTarget(width, width / 2, {
          count: 2,
          depthBuffer: false,
          generateMipmaps: true,
          minFilter: LinearMipmapLinearFilter,
        });
        entries.set(world.key, map);
        for (const t of map.textures) {
          t.wrapS = RepeatWrapping;
          t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
        }
      } else map.setSize(width, width / 2);
      shader.uniforms.uTint!.value.set(world.tint);
      shader.uniforms.uSeed!.value = (world.seed % 10007) * 0.007;
      shader.uniforms.uGas!.value = world.gas;
      renderer.setRenderTarget(map);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      return map;
    },
    dispose() {
      for (const map of entries.values()) map.dispose();
      entries.clear();
      plane.dispose();
      shader.dispose();
    },
  };
}
