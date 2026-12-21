"use client";

/**
 * WebGL backdrop for the "Kış Masalı Gecesi" invitation (three.js, loaded only for this theme).
 * Moonlit snowy valley: sky dome, twinkling stars, flowing aurora, glowing moon, layered
 * mountains, instanced snowy pines, a lit pavilion with lanterns, and GPU-driven 3D snowfall.
 * The camera drifts with the pointer or device tilt and glides into the valley when the invite opens.
 * Falls back to a still image without WebGL; renders a single still frame under reduced motion.
 */
import { useEffect, useRef, useState } from "react";
import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  FogExp2,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Points,
  Scene,
  ShaderMaterial,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type Material,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type Props = {
  /** true once the guest opens the invite: the camera glides into the valley. */
  opening: boolean;
  reduced: boolean;
  /** Still images used when WebGL is not available. */
  fallbackGate?: string;
  fallbackPage?: string;
  /** Page scroller: deeper pages move the camera a little closer to the pavilion. */
  getScroller?: () => HTMLElement | null;
};

const GLIDE_MS = 1800;
const MOON_DIR = new Vector3(0.06, 0.36, -1).normalize();

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function webglAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/* ------------------------------------------------------------------ shaders */

const SKY_VS = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const SKY_FS = `
uniform vec3 uMoonDir;
varying vec3 vDir;
void main() {
  float h = vDir.y;
  vec3 zenith = vec3(0.020, 0.043, 0.102);
  vec3 mid = vec3(0.060, 0.120, 0.230);
  vec3 horizon = vec3(0.300, 0.420, 0.580);
  vec3 col = mix(horizon, mid, smoothstep(-0.02, 0.22, h));
  col = mix(col, zenith, smoothstep(0.22, 0.85, h));
  float m = max(dot(normalize(vDir), uMoonDir), 0.0);
  col += vec3(0.55, 0.65, 0.85) * (pow(m, 18.0) * 0.35 + pow(m, 4.0) * 0.08);
  gl_FragColor = vec4(col, 1.0);
}`;

const STAR_VS = `
uniform float uTime;
uniform float uPx;
attribute float aSize;
attribute float aPhase;
attribute float aSpeed;
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float tw = 0.55 + 0.45 * sin(uTime * aSpeed + aPhase);
  vA = tw * smoothstep(0.02, 0.18, normalize(position).y);
  gl_PointSize = aSize * uPx * (0.75 + 0.5 * tw);
  gl_Position = projectionMatrix * mv;
}`;
const STAR_FS = `
varying float vA;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p);
  float core = smoothstep(0.5, 0.0, d);
  float glint = max(0.0, 1.0 - abs(p.x) * 14.0) * max(0.0, 1.0 - abs(p.y) * 2.2)
              + max(0.0, 1.0 - abs(p.y) * 14.0) * max(0.0, 1.0 - abs(p.x) * 2.2);
  float a = (pow(core, 3.0) + glint * 0.35) * vA;
  gl_FragColor = vec4(vec3(0.92, 0.95, 1.0) * a, a);
}`;

const MOON_VS = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const MOON_FS = `
uniform float uTime;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec2 p = vUv - 0.5;
  float d = length(p);
  float r = 0.085;
  float disc = smoothstep(r, r - 0.004, d);
  vec2 q = p / r;
  float maria = noise(q * 2.2 + 3.1) * 0.65 + noise(q * 4.7 + 7.3) * 0.35;
  float crater = 0.0;
  crater += smoothstep(0.24, 0.0, length(q - vec2(-0.32, 0.28))) * 0.5;
  crater += smoothstep(0.16, 0.0, length(q - vec2(0.38, -0.12))) * 0.45;
  crater += smoothstep(0.12, 0.0, length(q - vec2(-0.05, -0.45))) * 0.4;
  crater += smoothstep(0.1, 0.0, length(q - vec2(0.18, 0.46))) * 0.35;
  float shade = smoothstep(0.45, 0.75, maria) * 0.55 + crater;
  float limb = 1.0 - pow(clamp(length(q), 0.0, 1.0), 4.0) * 0.18;
  vec3 moon = mix(vec3(1.0, 0.97, 0.9), vec3(0.8, 0.79, 0.74), clamp(shade, 0.0, 1.0)) * limb;
  float breathe = 0.92 + 0.08 * sin(uTime * 0.6);
  float halo = exp(-(d - r) * 18.0) * 0.42 * breathe + exp(-(d - r) * 5.0) * 0.14;
  halo *= step(r - 0.002, d);
  vec3 col = moon * disc * 0.92 + vec3(0.62, 0.74, 1.0) * halo * (1.0 - disc);
  float a = max(disc, halo);
  gl_FragColor = vec4(col, a);
}`;

const AURORA_VS = `
uniform float uTime;
uniform float uSeed;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 p = position;
  float x = p.x;
  p.y += sin(x * 0.012 + uTime * 0.18 + uSeed) * 10.0 + sin(x * 0.031 - uTime * 0.11 + uSeed * 2.0) * 4.0;
  p.z += sin(x * 0.008 + uTime * 0.07 + uSeed) * 25.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const AURORA_FS = `
uniform float uTime;
uniform float uSeed;
uniform float uStrength;
varying vec2 vUv;
float hash(float n) { return fract(sin(n) * 43758.5453); }
float noise(float x) { float i = floor(x); float f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash(i), hash(i + 1.0), f); }
void main() {
  float x = vUv.x * 60.0 + uSeed * 10.0;
  float rays = noise(x + uTime * 0.35) * 0.6 + noise(x * 2.3 - uTime * 0.5) * 0.4;
  rays = pow(rays, 1.6);
  float bottom = smoothstep(0.0, 0.12, vUv.y);
  float top = pow(1.0 - vUv.y, 1.8);
  float ends = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
  float a = bottom * top * ends * (0.35 + rays) * uStrength;
  vec3 green = vec3(0.35, 1.0, 0.72);
  vec3 violet = vec3(0.62, 0.48, 1.0);
  vec3 col = mix(green, violet, smoothstep(0.25, 0.9, vUv.y));
  gl_FragColor = vec4(col * a, a);
}`;

const SNOW_VS = `
uniform float uTime;
uniform float uPx;
uniform vec3 uBoxMin;
uniform vec3 uBoxSize;
uniform vec3 uCam;
attribute float aSize;
attribute float aSpeed;
attribute float aPhase;
varying float vA;
void main() {
  vec3 p = position;
  p.y = uBoxMin.y + mod(p.y - uBoxMin.y - uTime * aSpeed, uBoxSize.y);
  p.x += sin(uTime * (0.35 + aSpeed * 0.15) + aPhase) * 0.9 + uTime * 0.35;
  p.z += cos(uTime * 0.27 + aPhase * 1.7) * 0.6;
  vec2 rel = p.xz - uCam.xz - uBoxMin.xz;
  p.xz = uCam.xz + uBoxMin.xz + mod(rel, uBoxSize.xz);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float dist = -mv.z;
  gl_PointSize = clamp(aSize * uPx * (36.0 / max(dist, 0.1)), 1.0, 64.0 * uPx);
  vA = smoothstep(0.6, 3.0, dist) * (1.0 - smoothstep(38.0, 70.0, dist));
  gl_Position = projectionMatrix * mv;
}`;
const SNOW_FS = `
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.05, d);
  a = a * a * vA * 0.9;
  gl_FragColor = vec4(vec3(0.97, 0.985, 1.0), a);
}`;

const GLOW_VS = `
uniform float uTime;
uniform float uPx;
attribute float aSize;
attribute float aPhase;
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float flick = 0.82 + 0.1 * sin(uTime * 7.3 + aPhase) + 0.08 * sin(uTime * 12.7 + aPhase * 2.1);
  vA = flick;
  gl_PointSize = aSize * uPx * (60.0 / max(-mv.z, 0.1)) * flick;
  gl_Position = projectionMatrix * mv;
}`;
const GLOW_FS = `
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = pow(smoothstep(0.5, 0.0, d), 1.7) * vA;
  float core = pow(smoothstep(0.18, 0.0, d), 2.0);
  vec3 col = mix(vec3(1.0, 0.55, 0.18), vec3(1.0, 0.92, 0.7), core);
  gl_FragColor = vec4(col * a * 1.25, 1.0);
}`;

/* ---------------------------------------------------------------- builders */

function pointsGeometry(attrs: Record<string, { data: number[]; size: number }>) {
  const g = new BufferGeometry();
  for (const [name, { data, size }] of Object.entries(attrs)) g.setAttribute(name, new Float32BufferAttribute(data, size));
  return g;
}

function colorize(geo: BufferGeometry, hex: string) {
  const c = new Color(hex);
  const n = geo.getAttribute("position").count;
  const data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    data[i * 3] = c.r;
    data[i * 3 + 1] = c.g;
    data[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new Float32BufferAttribute(data, 3));
  return geo.index ? geo.toNonIndexed() : geo;
}

/** One pine with baked colours: trunk, four needle tiers and a snow cap on each tier. */
function pineGeometry() {
  const parts: BufferGeometry[] = [];
  const trunk = new CylinderGeometry(0.16, 0.22, 1.1, 6);
  trunk.translate(0, 0.55, 0);
  parts.push(colorize(trunk, "#2b2520"));
  const tiers = [
    { r: 2.0, h: 2.6, y: 0.8 },
    { r: 1.6, h: 2.3, y: 2.0 },
    { r: 1.2, h: 2.0, y: 3.1 },
    { r: 0.75, h: 1.7, y: 4.1 },
  ];
  for (const t of tiers) {
    const cone = new ConeGeometry(t.r, t.h, 8);
    cone.translate(0, t.y + t.h / 2, 0);
    parts.push(colorize(cone, "#16323a"));
    const snow = new ConeGeometry(t.r * 0.72, t.h * 0.5, 8);
    snow.translate(0, t.y + t.h * 0.78, 0);
    parts.push(colorize(snow, "#eef4fa"));
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

function mountainRange(seed: number, z: number, peak: number, base: string, snow: string, snowFrom: number) {
  const rand = rng(seed);
  const shape = new Shape();
  const x0 = -520;
  const x1 = 520;
  shape.moveTo(x0, -10);
  const steps = 46;
  for (let i = 0; i <= steps; i++) {
    const x = x0 + ((x1 - x0) * i) / steps;
    const ridge = Math.sin(i * 0.9 + seed) * 0.35 + Math.sin(i * 0.31 + seed * 2) * 0.45 + rand() * 0.35;
    const y = peak * (0.35 + 0.65 * Math.max(0, ridge));
    shape.lineTo(x, y);
  }
  shape.lineTo(x1, -10);
  shape.lineTo(x0, -10);
  const geo = new ShapeGeometry(shape, 1);
  const pos = geo.getAttribute("position");
  const colors = new Float32Array(pos.count * 3);
  const a = new Color(base);
  const b = new Color(snow);
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = Math.min(1, Math.max(0, (y - snowFrom) / Math.max(1, peak - snowFrom)));
    c.copy(a).lerp(b, t);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new Float32BufferAttribute(colors, 3));
  const mesh = new Mesh(geo, new MeshBasicMaterial({ vertexColors: true, fog: true }));
  mesh.position.z = z;
  return mesh;
}

function groundMesh() {
  const geo = new PlaneGeometry(420, 420, 90, 90);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute("position");
  const colors = new Float32Array(pos.count * 3);
  const snow = new Color("#c3d3e6");
  const pathCol = new Color("#e4edf7");
  const shade = new Color("#8ea6c4");
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const onPath = Math.max(0, 1 - Math.abs(x) / 2.2) * (z > -30 ? 1 : 0);
    const mound = Math.sin(x * 0.11) * Math.cos(z * 0.07) * 0.9 + Math.sin(x * 0.037 + z * 0.05) * 1.4;
    const y = Math.abs(x) < 3 ? mound * 0.1 : mound * Math.min(1, (Math.abs(x) - 3) / 8);
    pos.setY(i, y - (onPath > 0 ? 0.04 : 0));
    c.copy(snow).lerp(shade, Math.max(0, -mound) * 0.25).lerp(pathCol, onPath * 0.6);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return new Mesh(geo, new MeshLambertMaterial({ vertexColors: true }));
}

function pavilion() {
  const group = new Object3D();
  const white = new MeshLambertMaterial({ color: "#e6edf5" });
  const snow = new MeshLambertMaterial({ color: "#f7fbff" });
  const gold = new MeshLambertMaterial({ color: "#c9a35a", emissive: new Color("#5a3d10") });
  const warm = new MeshBasicMaterial({ color: "#ffcf86" });

  const base = new Mesh(new CylinderGeometry(5.4, 5.8, 0.7, 40), white);
  base.position.y = 0.35;
  const baseSnow = new Mesh(new CylinderGeometry(5.5, 5.5, 0.12, 40), snow);
  baseSnow.position.y = 0.76;
  const core = new Mesh(new CylinderGeometry(3.8, 3.8, 3.9, 32, 1, true), warm);
  core.position.y = 2.75;
  const floor = new Mesh(new CylinderGeometry(3.8, 3.8, 0.05, 32), warm);
  floor.position.y = 0.82;
  const ring = new Mesh(new CylinderGeometry(4.75, 4.75, 0.55, 40), white);
  ring.position.y = 4.95;
  const goldBand = new Mesh(new CylinderGeometry(4.8, 4.8, 0.1, 40), gold);
  goldBand.position.y = 4.7;
  const dome = new Mesh(new SphereGeometry(4.7, 40, 18, 0, Math.PI * 2, 0, Math.PI / 2), snow);
  dome.scale.y = 0.78;
  dome.position.y = 5.2;
  const finial = new Mesh(new SphereGeometry(0.28, 16, 12), gold);
  finial.position.y = 9.1;
  const spire = new Mesh(new CylinderGeometry(0.05, 0.08, 0.9, 8), gold);
  spire.position.y = 8.65;
  group.add(base, baseSnow, core, floor, ring, goldBand, dome, finial, spire);

  const col = new CylinderGeometry(0.24, 0.27, 3.9, 12);
  const cols = new InstancedMesh(col, white, 10);
  const m = new Object3D();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    m.position.set(Math.cos(a) * 4.35, 2.75, Math.sin(a) * 4.35);
    m.updateMatrix();
    cols.setMatrixAt(i, m.matrix);
  }
  group.add(cols);
  return group;
}

/* ---------------------------------------------------------------- component */

export default function WinterScene({ opening, reduced, fallbackGate, fallbackPage, getScroller }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const openingRef = useRef(opening);
  const glideStart = useRef<number | null>(opening ? -Infinity : null);
  const redrawRef = useRef<(() => void) | null>(null);
  const scrollerRef = useRef(getScroller);
  scrollerRef.current = getScroller;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (opening && !openingRef.current) glideStart.current = reduced ? -Infinity : performance.now();
    openingRef.current = opening;
    redrawRef.current?.();
  }, [opening, reduced]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (!webglAvailable()) {
      setFailed(true);
      return;
    }

    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const px = Math.min(window.devicePixelRatio || 1, 1.5);
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: !coarse, powerPreference: "high-performance", stencil: false });
    } catch {
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(px);
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.setClearColor("#0b1730");
    const canvas = renderer.domElement;
    canvas.setAttribute("aria-hidden", "true");
    host.appendChild(canvas);

    const onLost = (e: Event) => {
      e.preventDefault();
      setFailed(true);
    };
    canvas.addEventListener("webglcontextlost", onLost);

    const scene = new Scene();
    scene.fog = new FogExp2("#34507a", 0.0052);
    const camera = new PerspectiveCamera(55, 1, 0.1, 1200);

    /* sky */
    const skyMat = new ShaderMaterial({
      vertexShader: SKY_VS,
      fragmentShader: SKY_FS,
      uniforms: { uMoonDir: { value: MOON_DIR } },
      side: BackSide,
      depthWrite: false,
      fog: false,
    });
    const sky = new Mesh(new SphereGeometry(600, 32, 16), skyMat);
    scene.add(sky);

    /* stars */
    const rand = rng(7);
    const starCount = coarse ? 900 : 1600;
    const starPos: number[] = [];
    const starSize: number[] = [];
    const starPhase: number[] = [];
    const starSpeed: number[] = [];
    for (let i = 0; i < starCount; i++) {
      const u = rand() * Math.PI * 2;
      const v = 0.04 + Math.pow(rand(), 0.8) * 0.96;
      const r = Math.sqrt(1 - v * v);
      starPos.push(Math.cos(u) * r * 560, v * 560, Math.sin(u) * r * 560);
      starSize.push(1.2 + Math.pow(rand(), 3) * 3.6);
      starPhase.push(rand() * Math.PI * 2);
      starSpeed.push(0.6 + rand() * 2.4);
    }
    const starMat = new ShaderMaterial({
      vertexShader: STAR_VS,
      fragmentShader: STAR_FS,
      uniforms: { uTime: { value: 0 }, uPx: { value: px } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
    });
    const stars = new Points(
      pointsGeometry({
        position: { data: starPos, size: 3 },
        aSize: { data: starSize, size: 1 },
        aPhase: { data: starPhase, size: 1 },
        aSpeed: { data: starSpeed, size: 1 },
      }),
      starMat,
    );
    scene.add(stars);

    /* moon */
    const moonMat = new ShaderMaterial({
      vertexShader: MOON_VS,
      fragmentShader: MOON_FS,
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    const moon = new Mesh(new PlaneGeometry(300, 300), moonMat);
    moon.position.copy(MOON_DIR).multiplyScalar(520);
    scene.add(moon);

    /* aurora ribbons */
    const auroraMats: ShaderMaterial[] = [];
    [
      { y: 150, z: -430, x: -40, w: 900, h: 140, seed: 0.0, s: 0.9 },
      { y: 190, z: -470, x: 120, w: 760, h: 120, seed: 2.7, s: 0.6 },
      { y: 125, z: -390, x: -160, w: 620, h: 90, seed: 5.1, s: 0.5 },
    ].forEach((a) => {
      const mat = new ShaderMaterial({
        vertexShader: AURORA_VS,
        fragmentShader: AURORA_FS,
        uniforms: { uTime: { value: 0 }, uSeed: { value: a.seed }, uStrength: { value: a.s } },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
        fog: false,
      });
      auroraMats.push(mat);
      const ribbon = new Mesh(new PlaneGeometry(a.w, a.h, 120, 1), mat);
      ribbon.position.set(a.x, a.y, a.z);
      ribbon.rotation.x = 0.12;
      scene.add(ribbon);
    });

    /* mountains, far to near */
    scene.add(mountainRange(3, -340, 78, "#3a5a80", "#c9d9ea", 46));
    scene.add(mountainRange(9, -260, 46, "#2f4c6e", "#b8cde2", 30));
    scene.add(mountainRange(15, -180, 24, "#243f60", "#a9bfd6", 15));

    /* ground */
    scene.add(groundMesh());

    /* lights */
    scene.add(new HemisphereLight("#a9c1e6", "#2a3550", 1.35));
    const moonLight = new DirectionalLight("#d6e2ff", 1.6);
    moonLight.position.copy(MOON_DIR).multiplyScalar(100);
    scene.add(moonLight);
    const warmLight = new PointLight("#ffb45c", 90, 34, 2);
    warmLight.position.set(0, 3, -30);
    scene.add(warmLight);

    /* pavilion */
    const pav = pavilion();
    pav.position.set(0, 0, -30);
    scene.add(pav);

    /* pines */
    const pineGeo = pineGeometry();
    const pineMat = new MeshLambertMaterial({ vertexColors: true });
    const prand = rng(21);
    const spots: { x: number; z: number; s: number }[] = [];
    const tryAdd = (x: number, z: number, s: number) => {
      if (Math.abs(x) < 3.6 && z > -40) return;
      if (Math.hypot(x, z + 30) < 9) return;
      spots.push({ x, z, s });
    };
    const pineCount = coarse ? 150 : 230;
    for (let i = 0; i < pineCount; i++) {
      const side = prand() < 0.5 ? -1 : 1;
      const z = 14 - Math.pow(prand(), 0.85) * 170;
      const near = Math.max(0, z + 40) / 54;
      const x = side * (4.5 + prand() * (18 + (1 - near) * 70));
      tryAdd(x, z, 0.75 + prand() * 1.05);
    }
    [[-6.5, 9, 1.9], [7, 8, 2.1], [-9.5, 3, 1.6], [10, 2, 1.7], [-5, -14, 1.4], [5.5, -16, 1.5]].forEach(([x, z, s]) => tryAdd(x, z, s));
    const pines = new InstancedMesh(pineGeo, pineMat, spots.length);
    const dummy = new Object3D();
    spots.forEach((p, i) => {
      dummy.position.set(p.x, 0, p.z);
      dummy.rotation.set(0, prand() * Math.PI * 2, 0);
      dummy.scale.setScalar(p.s);
      dummy.updateMatrix();
      pines.setMatrixAt(i, dummy.matrix);
    });
    scene.add(pines);

    /* lanterns along the path */
    const postGeo = new CylinderGeometry(0.05, 0.06, 1.5, 6);
    const lampGeo = new CylinderGeometry(0.16, 0.13, 0.32, 6);
    const lanternZ = [10, 4, -2, -8, -14, -20];
    const posts = new InstancedMesh(postGeo, new MeshLambertMaterial({ color: "#2a2e3a" }), lanternZ.length * 2);
    const lamps = new InstancedMesh(lampGeo, new MeshBasicMaterial({ color: "#ffd38a" }), lanternZ.length * 2);
    const glowPos: number[] = [];
    const glowSize: number[] = [];
    const glowPhase: number[] = [];
    let li = 0;
    for (const z of lanternZ) {
      for (const side of [-1, 1]) {
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.position.set(side * 2.7, 0.75, z);
        dummy.updateMatrix();
        posts.setMatrixAt(li, dummy.matrix);
        dummy.position.set(side * 2.7, 1.62, z);
        dummy.updateMatrix();
        lamps.setMatrixAt(li, dummy.matrix);
        glowPos.push(side * 2.7, 1.62, z);
        glowSize.push(11);
        glowPhase.push(li * 1.37);
        li++;
      }
    }
    // pavilion glow and a few warm windows of the pavilion core
    glowPos.push(0, 3, -30);
    glowSize.push(26);
    glowPhase.push(0.5);
    scene.add(posts, lamps);
    const glowMat = new ShaderMaterial({
      vertexShader: GLOW_VS,
      fragmentShader: GLOW_FS,
      uniforms: { uTime: { value: 0 }, uPx: { value: px } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
    });
    scene.add(
      new Points(
        pointsGeometry({
          position: { data: glowPos, size: 3 },
          aSize: { data: glowSize, size: 1 },
          aPhase: { data: glowPhase, size: 1 },
        }),
        glowMat,
      ),
    );

    /* snowfall (positions animated on the GPU) */
    const snowCount = coarse ? 2600 : 5200;
    const boxMin = new Vector3(-36, -1, -70);
    const boxSize = new Vector3(72, 32, 76);
    const srand = rng(33);
    const snowPos: number[] = [];
    const snowSize: number[] = [];
    const snowSpeed: number[] = [];
    const snowPhase: number[] = [];
    for (let i = 0; i < snowCount; i++) {
      snowPos.push(boxMin.x + srand() * boxSize.x, boxMin.y + srand() * boxSize.y, boxMin.z + srand() * boxSize.z);
      const big = Math.pow(srand(), 2.4);
      snowSize.push(1.3 + big * 4.2);
      snowSpeed.push(0.7 + srand() * 1.3);
      snowPhase.push(srand() * Math.PI * 2);
    }
    const snowMat = new ShaderMaterial({
      vertexShader: SNOW_VS,
      fragmentShader: SNOW_FS,
      uniforms: {
        uTime: { value: 0 },
        uPx: { value: px },
        uBoxMin: { value: boxMin },
        uBoxSize: { value: boxSize },
        uCam: { value: new Vector3() },
      },
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    const snow = new Points(
      pointsGeometry({
        position: { data: snowPos, size: 3 },
        aSize: { data: snowSize, size: 1 },
        aSpeed: { data: snowSpeed, size: 1 },
        aPhase: { data: snowPhase, size: 1 },
      }),
      snowMat,
    );
    snow.frustumCulled = false;
    scene.add(snow);

    /* camera poses */
    const gatePos = new Vector3(0, 3.6, 24);
    const gateLook = new Vector3(0, 8.5, -40);
    const openPos = new Vector3(0, 3.4, 13);
    const openLook = new Vector3(0, 15.5, -40);
    const camPos = new Vector3();
    const camLook = new Vector3();
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

    const onPointer = (e: PointerEvent) => {
      pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
    };
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      pointer.tx = Math.max(-1, Math.min(1, e.gamma / 25));
      pointer.ty = Math.max(-1, Math.min(1, (e.beta - 45) / 30));
    };
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("deviceorientation", onTilt, { passive: true });

    const resize = () => {
      const w = host.clientWidth || 1;
      const h = host.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = camera.aspect < 0.8 ? 62 : camera.aspect < 1.3 ? 54 : 46;
      camera.updateProjectionMatrix();
    };
    resize();

    const start = performance.now();
    const place = (now: number, still: boolean) => {
      const t = (now - start) / 1000;
      let g = 0;
      if (openingRef.current) {
        const s = glideStart.current;
        g = s === null || s === -Infinity || still ? 1 : ease(Math.min(1, (now - s) / GLIDE_MS));
      }
      let progress = 0;
      const scroller = scrollerRef.current?.();
      if (scroller && openingRef.current) {
        const max = scroller.scrollHeight - scroller.clientHeight;
        progress = max > 0 ? scroller.scrollTop / max : 0;
      }
      camPos.lerpVectors(gatePos, openPos, g);
      camLook.lerpVectors(gateLook, openLook, g);
      camPos.z -= progress * 13;
      camPos.y += progress * 0.6;
      if (!still) {
        pointer.x += (pointer.tx - pointer.x) * 0.04;
        pointer.y += (pointer.ty - pointer.y) * 0.04;
        camPos.x += pointer.x * 1.4 + Math.sin(t * 0.21) * 0.35;
        camPos.y += -pointer.y * 0.45 + Math.sin(t * 0.17) * 0.15;
        camLook.x += pointer.x * 2.5;
      }
      camera.position.copy(camPos);
      camera.lookAt(camLook);
      moon.quaternion.copy(camera.quaternion);
      sky.position.copy(camera.position);
      stars.position.copy(camera.position);

      starMat.uniforms.uTime.value = t;
      moonMat.uniforms.uTime.value = t;
      glowMat.uniforms.uTime.value = t;
      snowMat.uniforms.uTime.value = t;
      (snowMat.uniforms.uCam.value as Vector3).copy(camera.position);
      auroraMats.forEach((m) => (m.uniforms.uTime.value = t));
      warmLight.intensity = 90 * (0.9 + 0.06 * Math.sin(t * 6.1) + 0.04 * Math.sin(t * 11.3));
    };

    let raf = 0;
    let visible = true;
    let onScreen = true;
    const frame = (now: number) => {
      raf = 0;
      if (!visible || !onScreen) return;
      place(now, false);
      renderer.render(scene, camera);
      raf = requestAnimationFrame(frame);
    };
    const drawStill = () => {
      place(start + 4000, true);
      renderer.render(scene, camera);
    };
    const run = () => {
      if (reduced) {
        drawStill();
        return;
      }
      if (!raf && visible && onScreen) raf = requestAnimationFrame(frame);
    };
    redrawRef.current = () => {
      if (reduced) drawStill();
    };

    const onVisibility = () => {
      visible = document.visibilityState === "visible";
      run();
    };
    document.addEventListener("visibilitychange", onVisibility);
    const io = new IntersectionObserver((entries) => {
      onScreen = entries.some((e) => e.isIntersecting);
      run();
    });
    io.observe(host);
    const ro = new ResizeObserver(() => {
      resize();
      if (reduced) drawStill();
    });
    ro.observe(host);
    run();

    return () => {
      if (raf) cancelAnimationFrame(raf);
      redrawRef.current = null;
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("deviceorientation", onTilt);
      canvas.removeEventListener("webglcontextlost", onLost);
      const materials = new Set<Material>();
      scene.traverse((obj) => {
        const mesh = obj as Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material as Material | Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => materials.add(m));
        else if (mat) materials.add(mat);
      });
      materials.forEach((m) => m.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, [reduced]);

  if (failed) {
    const src = opening ? fallbackPage : fallbackGate;
    return src ? <img className="stg-scene__still" src={src} alt="" draggable={false} decoding="async" /> : null;
  }
  return <div ref={hostRef} className="stg-scene__gl" />;
}
