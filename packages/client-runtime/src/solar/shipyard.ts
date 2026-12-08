import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  ShaderMaterial,
  type Vector3Tuple,
} from "three";
import { SHIP_COLOR } from "../solarChart.ts";
import type { ShipStatus } from "../solarSystem.ts";

// A loft is a series of bevelled cross sections: lengthwise position, half-beam, keel and deck.
type Section = readonly [number, number, number, number];
function shipHull() {
  const positions: number[] = [],
    colors: number[] = [];
  const tint = new Color();
  function tri(a: Vector3Tuple, b: Vector3Tuple, c: Vector3Tuple, color: number) {
    positions.push(...a, ...b, ...c);
    tint.setHex(color);
    for (let i = 0; i < 3; i++) colors.push(tint.r, tint.g, tint.b);
  }
  function loft(x: number, sections: readonly Section[], top: number, side: number) {
    const rings = sections.map(([z, w, b, t]): Vector3Tuple[] => [
      [x - w, (t + b) * 0.5, z],
      [x - w * 0.64, b, z],
      [x + w * 0.64, b, z],
      [x + w, (t + b) * 0.5, z],
      [x + w * 0.61, t, z],
      [x - w * 0.61, t, z],
    ]);
    rings.forEach((s, i) => {
      const next = rings[i + 1];
      for (let j = 0; j < 6; j++) {
        const k = (j + 1) % 6;
        if (next) {
          const color = j === 4 ? top : j === 3 || j === 5 ? side : 0x344759;
          tri(s[j]!, s[k]!, next[k]!, color);
          tri(s[j]!, next[k]!, next[j]!, color);
        }
        if (i === 0)
          tri([x, (sections[0]![2] + sections[0]![3]) / 2, sections[0]![0]], s[k]!, s[j]!, side);
        if (!next)
          tri([x, (sections[i]![2] + sections[i]![3]) / 2, sections[i]![0]], s[j]!, s[k]!, top);
      }
    });
  }
  loft(
    0,
    [
      [-1.28, 0.27, -0.17, 0.13],
      [-0.91, 0.37, -0.23, 0.2],
      [-0.16, 0.33, -0.15, 0.21],
      [0.91, 0.15, -0.09, 0.12],
      [1.6, 0.022, -0.012, 0.025],
    ],
    0xc5cfd2,
    0x82919c,
  );
  loft(
    0,
    [
      [-0.83, 0.21, 0.17, 0.29],
      [-0.66, 0.25, 0.17, 0.38],
      [-0.18, 0.19, 0.175, 0.42],
      [0.34, 0.105, 0.15, 0.25],
      [0.52, 0.04, 0.12, 0.17],
    ],
    0xaab8c5,
    0x586b81,
  );
  loft(
    0,
    [
      [-0.16, 0.141, 0.32, 0.425],
      [0.08, 0.12, 0.27, 0.39],
      [0.29, 0.073, 0.22, 0.262],
    ],
    0x447f99,
    0x233d55,
  );
  for (const s of [-1, 1]) {
    const a: Vector3Tuple = [s * 0.18, 0.03, 0.69],
      b: Vector3Tuple = [s * 0.87, 0.01, -0.74],
      c: Vector3Tuple = [s * 0.71, 0.055, -1.02],
      d: Vector3Tuple = [s * 0.19, 0.095, -0.77];
    const underside: Vector3Tuple = [s * 0.34, -0.14, -0.52];
    const finRear: Vector3Tuple = [s * 0.67, 0.11, -1.23],
      finPeak: Vector3Tuple = [s * 0.83, 0.39, -1.31],
      finFoot: Vector3Tuple = [s * 0.63, 0.12, -0.57];
    const inner: Vector3Tuple = [s * 0.61, 0.15, -1.05];
    tri(finFoot, finPeak, finRear, 0x939fa1);
    tri(finRear, finPeak, inner, 0x485d69);
    tri(inner, finPeak, finFoot, 0xafbdc0);
    if (s === 1) {
      tri(a, b, d, 0xb8c3c6);
      tri(b, c, d, 0x8295a1);
      tri(a, underside, b, 0x586677);
      tri(b, underside, c, 0x394857);
    } else {
      tri(a, d, b, 0xb8c3c6);
      tri(b, d, c, 0x8295a1);
      tri(a, b, underside, 0x586677);
      tri(b, c, underside, 0x394857);
    }
    loft(
      s * 0.63,
      [
        [-1.38, 0.115, -0.1, 0.09],
        [-1.19, 0.155, -0.15, 0.14],
        [-0.62, 0.14, -0.12, 0.15],
        [-0.17, 0.08, -0.065, 0.105],
        [0.15, 0.012, -0.018, 0.034],
      ],
      0xacb9bc,
      0x647687,
    );
    loft(
      s * 0.22,
      [
        [-1.06, 0.067, 0.095, 0.16],
        [-0.92, 0.07, 0.17, 0.233],
        [-0.45, 0.052, 0.17, 0.239],
      ],
      0xcfa26d,
      0x536279,
    );
    loft(
      s * 0.33,
      [
        [-1.42, 0.058, -0.05, 0.08],
        [-1.21, 0.09, -0.1, 0.13],
        [-0.83, 0.07, -0.04, 0.17],
      ],
      0xadb5b8,
      0x596a76,
    );
    loft(
      s * 0.24,
      [
        [-0.55, 0.064, 0.175, 0.245],
        [-0.32, 0.08, 0.17, 0.285],
        [-0.06, 0.049, 0.17, 0.255],
      ],
      0x9ca7a6,
      0x47535d,
    );
    loft(
      s * 0.19,
      [
        [-0.74, 0.026, 0.26, 0.3],
        [-0.71, 0.031, 0.27, 0.54],
        [-0.68, 0.016, 0.25, 0.35],
      ],
      0xc8bd9b,
      0x727d81,
    );
    for (let j = 0; j < 4; j++)
      loft(
        s * 0.63,
        [
          [-1.15 + j * 0.115, 0.105, 0.115, 0.159],
          [-1.115 + j * 0.115, 0.097, 0.117, 0.164],
        ],
        0x344452,
        0x4c5c6e,
      );
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function createShipyard() {
  const hull = shipHull();
  const armor = new MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.4,
    roughness: 0.43,
    flatShading: true,
  });
  armor.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying vec3 hullP; varying vec3 hullN;\n${shader.vertexShader}`.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nhullP=position; hullN=normal;",
    );
    shader.fragmentShader = `varying vec3 hullP; varying vec3 hullN;\n${shader.fragmentShader}`
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
      vec3 axis=abs(normalize(hullN));vec2 plate=vec2(axis.y>.55?hullP.x:hullP.y,hullP.z)*vec2(11.,5.2);
      plate.y+=.46*floor(plate.x);vec2 cell=floor(plate),f=fract(plate),w=max(fwidth(plate),vec2(.014));
      vec2 bevel=smoothstep(vec2(.016)-w,vec2(.04)+w,min(f,1.-f));float lod=1.-smoothstep(.21,.60,max(w.x,w.y));
      float batch=fract(sin(dot(cell,vec2(32.16,71.23)))*1901.91);
      diffuseColor.rgb*=mix(1.,(.76+.33*batch)*(.49+.51*bevel.x*bevel.y),lod);
      float sash=1.-smoothstep(.047,.062,abs(hullP.z-.71+.20*abs(hullP.x)));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.69,.33,.079),sash*.89);
    `,
      )
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `#include <emissivemap_fragment>
      float portholes=smoothstep(.14,.20,fract(hullP.z*16.))* (1.-smoothstep(.65,.73,fract(hullP.z*16.)));
      portholes*=1.-smoothstep(.006,.013,abs(hullP.y-.056));portholes*=smoothstep(.32,.68,abs(hullN.x))*(1.-smoothstep(.7,.82,hullP.z));
      totalEmissiveRadiance+=vec3(.50,.90,1.3)*portholes+vec3(.035,.075,.105)*pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
    `,
      );
  };
  const exhaust = new BufferGeometry();
  const jets: number[] = [],
    weights: number[] = [];
  for (const [x, z, r] of [
    [-0.63, -1.38, 0.09],
    [0.63, -1.38, 0.09],
    [0, -1.28, 0.15],
  ] as const) {
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6,
        b = a + Math.PI / 6;
      jets.push(
        x + Math.cos(a) * r,
        Math.sin(a) * r,
        z,
        x,
        0,
        z - 0.78,
        x + Math.cos(b) * r,
        Math.sin(b) * r,
        z,
      );
      weights.push(1, 0, 1);
    }
  }
  exhaust.setAttribute("position", new Float32BufferAttribute(jets, 3));
  exhaust.setAttribute("intensity", new Float32BufferAttribute(weights, 1));
  const lights = new BufferGeometry();
  const strips: number[] = [];
  function strip(x: number, y: number, z: number, w: number, l: number) {
    strips.push(
      x - w,
      y,
      z,
      x - w,
      y,
      z + l,
      x + w,
      y,
      z + l,
      x - w,
      y,
      z,
      x + w,
      y,
      z + l,
      x + w,
      y,
      z,
    );
  }
  for (const s of [-1, 1]) {
    strip(s * 0.63, 0.16, -0.67, 0.022, 0.39);
    strip(s * 0.158, 0.217, -0.36, 0.017, 0.32);
  }
  for (let i = 0; i < 4; i++) strip(0, 0.428, -0.15 + i * 0.045, 0.075, 0.015);
  for (const [x, z, r] of [
    [-0.63, -1.381, 0.074],
    [0.63, -1.381, 0.074],
    [0, -1.281, 0.104],
  ] as const)
    for (let i = 0; i < 12; i++) {
      const a = (-i * Math.PI) / 6,
        b = a - Math.PI / 6;
      strips.push(
        x,
        0,
        z,
        x + Math.cos(a) * r,
        Math.sin(a) * r,
        z,
        x + Math.cos(b) * r,
        Math.sin(b) * r,
        z,
      );
    }
  lights.setAttribute("position", new Float32BufferAttribute(strips, 3));
  const signals = new Map<ShipStatus, { stripe: MeshBasicMaterial; plume: ShaderMaterial }>();
  return {
    make(status: ShipStatus) {
      let signal = signals.get(status);
      if (!signal) {
        const col = new Color(SHIP_COLOR[status]);
        signal = {
          stripe: new MeshBasicMaterial({ color: col.clone().multiplyScalar(2.4) }),
          plume: new ShaderMaterial({
            transparent: true,
            side: DoubleSide,
            depthWrite: false,
            blending: AdditiveBlending,
            uniforms: { tint: { value: col }, thrust: { value: status === "working" ? 1 : 0.35 } },
            vertexShader: `attribute float intensity;varying float v;uniform float thrust;void main(){v=intensity;vec3 p=position;p.z+=.78*(1.-intensity)*(1.-thrust);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
            fragmentShader: `varying float v;uniform vec3 tint;void main(){gl_FragColor=vec4(mix(tint,vec3(.82,.93,1.),pow(v,5.))*2.,v*v*.85);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,
          }),
        };
        signals.set(status, signal);
      }
      const group = new Group();
      group.add(new Mesh(hull, armor), new Mesh(lights, signal.stripe));
      if (status !== "offline") group.add(new Mesh(exhaust, signal.plume));
      return group;
    },
    dispose() {
      hull.dispose();
      armor.dispose();
      exhaust.dispose();
      lights.dispose();
      for (const { stripe, plume } of signals.values()) {
        stripe.dispose();
        plume.dispose();
      }
    },
  };
}
