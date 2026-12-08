import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LineBasicMaterial,
  LineDashedMaterial,
  LineLoop,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Points,
  Quaternion,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  Vector4,
} from "three";
import type { FlightPlan, FlightWorld } from "../solarChart.ts";
import { SHIP_COLOR, fleetSection } from "./activity.ts";
import { atmosphere, corona, photosphere, planetMaterial, ringMaterial } from "./materials.ts";
import { createShipyard } from "./shipyard.ts";
import type { createSurfaceAtlas } from "./atlas.ts";

const UP = new Vector3(0, 1, 0);
const SLOTS = [
  [2.45, 0.65],
  [4.05, -2.62],
  [5.4, 2.34],
  [6.02, -1.3],
  [6.5, -0.07],
  [7.1, 3.18],
] as const;
export interface Contact {
  key: string;
  text: string;
  title: string;
  detail: string;
  priority: number;
  color: string;
  position: Vector3;
  radius: number;
  object: Object3D;
}
interface Body {
  key: string;
  center: Vector3;
  radius: number;
  eye: Vector3;
}
function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function siteNormals(view: Vector3, right: Vector3, count: number) {
  const up = view.clone().cross(right).normalize();
  return Array.from({ length: count }, (_, i) => {
    const a = 2.4 * i + 0.48,
      radial = i === 0 ? 0.37 : Math.min(0.94, 0.49 + 0.083 * i);
    return view
      .clone()
      .multiplyScalar(Math.sqrt(1 - radial * radial))
      .addScaledVector(right, Math.cos(a) * radial)
      .addScaledVector(up, Math.sin(a) * radial)
      .normalize();
  });
}
function colonies(world: FlightWorld, normals: Vector3[], radius: number, sun: Vector3) {
  const solid: Matrix4[] = [],
    lenses: Matrix4[] = [],
    arrays: Matrix4[] = [],
    shades: Color[] = [],
    colors: Color[] = [];
  const pose = new Object3D(),
    part = new Object3D();
  for (const [i, outpost] of world.outposts.entries()) {
    const normal = normals[i]!;
    const daylight = 0.055 + 0.9 * Math.max(0, normal.dot(sun));
    const shade = new Color(daylight, daylight, daylight * 1.08);
    pose.position.copy(normal).multiplyScalar(radius * 0.999);
    pose.scale.setScalar(radius);
    pose.quaternion.setFromUnitVectors(UP, normal);
    pose.updateMatrix();
    const add = (arr: Matrix4[], x: number, y: number, z: number, r: number, h: number) => {
      part.position.set(x, y, z);
      part.scale.set(r, h, r);
      part.updateMatrix();
      arr.push(pose.matrix.clone().multiply(part.matrix));
      if (arr === solid) shades.push(shade);
    };
    add(solid, 0, 0.003, 0, 0.052, 0.009);
    const tint = new Color(outpost.status ? SHIP_COLOR[outpost.status] : 0x5e7685);
    if (outpost.count) {
      add(solid, 0, 0.038, 0, 0.013, 0.074);
      add(lenses, 0, 0.077, 0, 0.0045, 0.008);
      colors.push(tint);
      for (const side of [-1, 1]) {
        part.position.set(side * 0.08, 0.014, 0);
        part.scale.set(0.058, 0.005, 0.025);
        part.updateMatrix();
        arrays.push(pose.matrix.clone().multiply(part.matrix));
        add(solid, side * 0.08, 0.007, 0, 0.005, 0.014);
        for (let k = 0; k < 3; k++) {
          add(lenses, side * (0.012 + k * 0.018), 0.004, -0.053, 0.0026, 0.003);
          colors.push(tint);
        }
      }
      for (let j = 0; j < Math.min(23, outpost.count * 4 + 3); j++) {
        const a = j * 2.4 + i,
          r = 0.023 + Math.sqrt(j) * 0.018,
          x = r * Math.cos(a),
          z = r * Math.sin(a),
          h = 0.018 + (j % 4) * 0.007;
        add(solid, x, h * 0.5, z, 0.011 + (j % 3) * 0.002, h);
        add(lenses, x, h * 0.71, z, 0.0105 + (j % 3) * 0.002, 0.003);
        colors.push(tint);
      }
    }
  }
  const group = new Group(),
    shape = new CylinderGeometry(0.79, 1, 1, 8);
  const wall = new MeshStandardMaterial({ color: 0xb9c6c9, metalness: 0.5, roughness: 0.48 });
  const lit = new MeshBasicMaterial({ color: new Color(1.8, 1.8, 1.8) });
  const buildings = new InstancedMesh(shape, wall, solid.length),
    lights = new InstancedMesh(shape, lit, lenses.length);
  solid.forEach((m, i) => {
    buildings.setMatrixAt(i, m);
    buildings.setColorAt(i, shades[i]!);
  });
  lenses.forEach((m, i) => {
    lights.setMatrixAt(i, m);
    lights.setColorAt(i, colors[i]!);
  });
  const panel = new BoxGeometry(),
    foil = new MeshStandardMaterial({ color: 0x41658b, metalness: 0.43, roughness: 0.29 });
  const collectors = new InstancedMesh(panel, foil, arrays.length);
  arrays.forEach((m, i) => collectors.setMatrixAt(i, m));
  group.add(buildings, lights, collectors);
  return {
    group,
    dispose() {
      collectors.dispose();
      panel.dispose();
      foil.dispose();
      buildings.dispose();
      lights.dispose();
      shape.dispose();
      wall.dispose();
      lit.dispose();
    },
  };
}

export function createSector(plan: FlightPlan, atlas: ReturnType<typeof createSurfaceAtlas>) {
  const root = new Group(),
    contacts: Contact[] = [],
    bodies: Body[] = [];
  const disposers = new Set<{ dispose: () => void }>();
  const keep = <T extends { dispose: () => void }>(resource: T) => {
    disposers.add(resource);
    return resource;
  };
  const orb = keep(new SphereGeometry(1, 72, 48)),
    ring = keep(new RingGeometry(1.24, 2.02, 180)),
    yard = keep(createShipyard());
  const orbitMaterial = keep(
    new LineBasicMaterial({ color: 0x86b6c8, transparent: true, opacity: 0.23, depthWrite: false }),
  );
  const circle = keep(
    new BufferGeometry().setFromPoints(
      Array.from(
        { length: 196 },
        (_, i) => new Vector3(Math.cos((i * Math.PI) / 98), 0, Math.sin((i * Math.PI) / 98)),
      ),
    ),
  );
  const star = new Mesh(orb, keep(photosphere()));
  star.scale.setScalar(0.68);
  root.add(star);
  const glow = new Mesh(keep(new PlaneGeometry(10.8, 10.8)), keep(corona()));
  glow.frustumCulled = false;
  root.add(glow);
  plan.worlds.forEach((world, i) => {
    const [orbit, angle] = SLOTS[i]!;
    const center = new Vector3(Math.cos(angle) * orbit, 0, Math.sin(angle) * orbit);
    const radius = [0.51, 0.71, 0.83, 0.78, 0.62, 0.75][i]! * (0.93 + (world.seed % 19) * 0.008);
    const sun = center.clone().negate().normalize();
    const forward = new Vector3(sun.z, 0, -sun.x).addScaledVector(sun, 0.44).normalize();
    const eye = forward.clone().addScaledVector(UP, 0.38).normalize(),
      right = new Vector3().crossVectors(UP, forward).normalize();
    bodies.push({ key: world.key, center, radius, eye });
    const detailed = plan.focus === world.key;
    const normals = siteNormals(eye, right, world.outposts.length);
    const sites = Array.from({ length: 9 }, (_, j) => {
      const n = normals[j],
        out = world.outposts[j];
      return n && out ? new Vector4(n.x, n.y, n.z, Math.min(1, out.count * 0.37)) : new Vector4();
    });
    const normal = UP.clone()
      .addScaledVector(right, -0.46 - (world.seed % 11) * 0.016)
      .addScaledVector(forward, 0.24 + (world.seed % 13) * 0.013)
      .normalize();
    const tilt = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), normal);
    const globe = new Mesh(
      orb,
      keep(planetMaterial(world, sun, normal, sites, atlas.surface(world, detailed))),
    );
    globe.position.copy(center);
    globe.scale.setScalar(radius);
    root.add(globe);
    const air = new Mesh(orb, keep(atmosphere(sun)));
    air.position.copy(center);
    air.scale.setScalar(radius * 1.027);
    root.add(air);
    if (world.ringed) {
      const belts = new Mesh(
        ring,
        keep(ringMaterial(world, sun.clone().applyQuaternion(tilt.clone().invert()))),
      );
      belts.quaternion.copy(tilt);
      belts.position.copy(center);
      belts.scale.setScalar(radius);
      root.add(belts);
    }
    if (!plan.focus) {
      const line = new LineLoop(circle, orbitMaterial);
      line.scale.setScalar(orbit);
      root.add(line);
      contacts.push({
        key: world.key,
        text: world.name,
        title: world.label,
        detail: world.detail,
        priority: !world.emphasized ? 3 : world.counts.attention ? 0 : world.counts.active ? 1 : 2,
        color: !world.emphasized
          ? SHIP_COLOR.offline
          : world.counts.attention
            ? SHIP_COLOR.waiting
            : world.counts.active
              ? SHIP_COLOR.working
              : world.tint,
        position: center,
        radius,
        object: globe,
      });
    }
    if (detailed) {
      const bases = keep(colonies(world, normals, radius, sun));
      bases.group.position.copy(center);
      root.add(bases.group);
    }
    if (!detailed && plan.focus) return;
    const orbitalAxis = forward.clone().multiplyScalar(0.82).addScaledVector(UP, -0.57).normalize();
    const orbitPlane = new Matrix4().makeBasis(
      right,
      orbitalAxis.clone().cross(right),
      orbitalAxis,
    );
    const bands = [
      { section: "attention", status: "waiting", radius: 1.44, phase: -0.66 },
      { section: "active", status: "working", radius: 1.82, phase: 2.85 },
      { section: "other", status: "docked", radius: 2.17, phase: 0.58 },
    ] as const;
    for (const [priority, band] of bands.entries()) {
      const ships = world.ships.filter((ship) => fleetSection(ship.status) === band.section);
      if (!ships.length) continue;
      const track = band.radius + (world.ringed ? 0.32 : 0);
      if (detailed) {
        const color = SHIP_COLOR[band.status];
        const material =
          band.section === "other"
            ? new LineDashedMaterial({
                color,
                transparent: true,
                opacity: 0.34,
                dashSize: 0.035,
                gapSize: 0.024,
                depthWrite: false,
              })
            : new LineBasicMaterial({ color, transparent: true, opacity: 0.42, depthWrite: false });
        const path = new LineLoop(circle, keep(material));
        if (band.section === "other") path.computeLineDistances();
        path.position.copy(center);
        path.quaternion.setFromRotationMatrix(orbitPlane);
        path.scale.setScalar(radius * track);
        root.add(path);
      }
      ships.forEach((ship, j) => {
        const a = band.phase + j * ((2 * Math.PI) / ships.length);
        const position = center
          .clone()
          .addScaledVector(right, Math.cos(a) * radius * track)
          .addScaledVector(orbitalAxis, Math.sin(a) * radius * track);
        const vessel = yard.make(ship.status);
        vessel.position.copy(position);
        vessel.scale.setScalar(radius * (detailed ? 0.27 : 0.12) * (1 - 0.07 * (j % 3)));
        const tangent = right
          .clone()
          .multiplyScalar(-Math.sin(a))
          .addScaledVector(orbitalAxis, Math.cos(a));
        vessel.rotation.order = "YXZ";
        vessel.rotation.y = Math.atan2(tangent.x, tangent.z);
        vessel.rotation.x = -Math.asin(tangent.y);
        vessel.rotation.z = 0.17 * Math.cos(a + 0.3);
        root.add(vessel);
        if (detailed)
          contacts.push({
            key: ship.key,
            text: ship.title,
            title: ship.title,
            detail: ship.detail,
            priority,
            color: SHIP_COLOR[ship.status],
            position,
            radius: radius * 0.19,
            object: vessel,
          });
      });
    }
  });
  const rnd = random(751),
    rocks = new InstancedMesh(
      keep(new IcosahedronGeometry(1, 1)),
      keep(new MeshStandardMaterial({ color: 0x675f59, roughness: 0.96, flatShading: true })),
      340,
    );
  const pose = new Object3D();
  for (let i = 0; i < rocks.count; i++) {
    const a = rnd() * Math.PI * 2,
      r = 4.62 + (rnd() + rnd() - 1) * 0.49,
      s = 0.006 + rnd() ** 3 * 0.035;
    pose.position.set(Math.cos(a) * r, (rnd() - 0.5) * 0.24, Math.sin(a) * r);
    pose.rotation.set(a, rnd() * 6, rnd() * 6);
    pose.scale.set(s * 0.8, s * 0.65, s * 1.37);
    pose.updateMatrix();
    rocks.setMatrixAt(i, pose.matrix);
  }
  root.add(keep(rocks));
  return {
    root,
    contacts,
    bodies,
    dispose() {
      for (const r of disposers) r.dispose();
    },
  };
}

export function distantStars() {
  const rnd = random(19781),
    positions: number[] = [],
    colors: number[] = [],
    sizes: number[] = [];
  for (let i = 0; i < 7500; i++) {
    const y = rnd() * 2 - 1,
      a = rnd() * Math.PI * 2,
      r = Math.sqrt(1 - y * y),
      d = 70 + 30 * rnd();
    positions.push(d * r * Math.cos(a), d * y, d * r * Math.sin(a));
    const heat = rnd();
    colors.push(
      ...(heat < 0.28 ? [1, 0.71, 0.51] : heat > 0.68 ? [0.52, 0.75, 1] : [0.89, 0.94, 1]),
    );
    sizes.push(0.65 + 3.9 * rnd() ** 6);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setAttribute("size", new Float32BufferAttribute(sizes, 1));
  const material = new ShaderMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { ratio: { value: 1 } },
    vertexShader: `attribute float size;uniform float ratio;varying vec3 c;varying float s;void main(){s=size;c=color;gl_PointSize=(size*2.+1.)*ratio;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 c;varying float s;void main(){vec2 p=gl_PointCoord*2.-1.;float r=dot(p,p);float core=exp(-23.*r);float glow=exp(-5.*r)*.23;
      float rays=smoothstep(3.,4.5,s)*.30*exp(-min(abs(p.x),abs(p.y))*29.)*exp(-2.*length(p));
      gl_FragColor=vec4(c*(.37+.20*s),core+glow+rays);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,
  });
  const points = new Points(geometry, material);
  return {
    points,
    material,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
