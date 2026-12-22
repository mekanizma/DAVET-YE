"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/*
 * Falling snow over the site, drawn with three.js on one fixed canvas that never takes clicks.
 * Every flake is animated on the GPU (a time uniform drives fall, sway and wind), so the page's
 * main thread does no per-frame work. Snow starts above the top edge and comes down.
 * Depth sets each flake's size, speed, focus and colour: far flakes are small, slow and
 * grey-blue, a few near ones are large, bright and out of focus. Flakes are soft irregular
 * clumps with a faint cool halo, so they stay visible on the site's light ivory pages.
 * Off for people who ask for reduced motion; paused while the tab is hidden.
 *
 * Falls during the season below, unless switched off in the admin (Yönetim → Görünüm). Visitors can switch it off with the snowflake button above the
 * support button; the choice is kept in localStorage.
 */

const OFF_KEY = "kar-kapali";
/** Season switch: snow falls only between these dates (month-day, inclusive). */
export const SNOW_SEASON = { enabled: true, from: "12-01", to: "02-28" };
/** Pages where snow would get in the way (the card editor). */
const NO_SNOW = [/\/tasarla(\/|$)/];

const VERTEX = /* glsl */ `
  attribute vec4 seed; // x, y (0..1), depth (0..1), random
  uniform float uTime;
  uniform vec2 uSize;
  uniform float uDpr;
  uniform float uWind;
  varying float vDepth;
  varying float vAlpha;
  varying float vSeed;
  varying float vStretch;

  void main() {
    float d = seed.z;
    float rnd = seed.w;
    // Small, far flakes drift down slowly; near ones fall faster.
    float speed = mix(38.0, 125.0, d) * mix(0.85, 1.15, fract(rnd * 7.13));
    float span = uSize.y + 80.0;
    // Flakes are spread evenly over the fall, but each one only shows once snow coming from
    // above the top edge could have reached it: the snowfall starts at the top and comes down.
    float y = mod(uTime * speed + seed.y * span, span) - 40.0;
    float arrived = step(y + 40.0, uTime * speed);

    // Gentle sway with its own rhythm per flake; big flakes also flutter.
    float f1 = mix(0.35, 1.1, fract(rnd * 3.7));
    float f2 = mix(1.6, 2.6, fract(rnd * 5.3));
    float sway = mix(3.0, 12.0, d);
    float x = seed.x * (uSize.x + 80.0) - 40.0
      + sin(uTime * f1 + rnd * 6.2831) * sway
      + sin(uTime * f2 + rnd * 12.0) * sway * 0.25 * smoothstep(0.6, 1.0, d)
      + uWind * speed * 0.18;                       // the breeze leans, at most ~18% of the fall
    x = mod(x + 40.0, uSize.x + 80.0) - 40.0;

    vDepth = d;
    vSeed = rnd;
    vStretch = smoothstep(0.8, 1.0, d) * 0.3;     // a little motion blur on near, fast flakes
    vAlpha = arrived * mix(0.45, 0.95, smoothstep(0.0, 0.7, d)) * (d > 0.94 ? 0.5 : 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(x, uSize.y - y, 0.0, 1.0);
    float size = mix(2.0, 9.5, d * d) * mix(0.8, 1.25, fract(rnd * 11.7)) + (d > 0.94 ? 9.0 : 0.0);
    gl_PointSize = size * uDpr;
  }
`;

const FRAGMENT = /* glsl */ `
  varying float vDepth;
  varying float vAlpha;
  varying float vSeed;
  varying float vStretch;

  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    p.y /= 1.0 + vStretch;
    float r = length(p);
    // An irregular, soft-edged clump rather than a perfect disc.
    float a = atan(p.y, p.x);
    float s = vSeed * 40.0;
    float edge = 0.62
      + 0.07 * sin(a * 3.0 + s)
      + 0.05 * sin(a * 5.0 + s * 1.7)
      + 0.03 * sin(a * 8.0 + s * 2.3);
    float blur = mix(0.22, 0.5, smoothstep(0.85, 1.0, vDepth));  // near flakes are out of focus
    float core = 1.0 - smoothstep(edge - blur, edge, r);
    core *= mix(0.7, 1.0, 1.0 - r);                                // denser in the middle
    // A faint cool halo just outside the flake keeps white snow readable on ivory pages.
    float halo = (1.0 - smoothstep(edge, edge + 0.32, r)) * (1.0 - core);
    float haloA = halo * mix(0.1, 0.2, vDepth) * (1.0 - smoothstep(0.9, 0.96, vDepth));
    float alpha = core + haloA;
    if (alpha < 0.01) discard;
    // Far flakes take on the cool grey-blue of the air; near ones are bright white.
    vec3 flake = mix(vec3(0.82, 0.86, 0.93), vec3(1.0), smoothstep(0.2, 0.8, vDepth));
    vec3 haloCol = vec3(0.45, 0.5, 0.6);
    vec3 col = mix(haloCol, flake, core / alpha);
    gl_FragColor = vec4(col, alpha * vAlpha);
  }
`;

function inSeason(now = new Date()) {
  if (!SNOW_SEASON.enabled) return false;
  const md = `${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const { from, to } = SNOW_SEASON;
  return from <= to ? md >= from && md <= to : md >= from || md <= to;
}

export default function SiteSnow({ enabled = true }: { enabled?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const pathname = usePathname() || "";
  const [available, setAvailable] = useState(false);
  const [off, setOff] = useState(false);
  const blocked = !enabled || NO_SNOW.some((re) => re.test(pathname));
  const on = available && !off && !blocked;

  useEffect(() => {
    try {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      setAvailable(inSeason() && !reduce);
      setOff(localStorage.getItem(OFF_KEY) === "1");
    } catch {
      setAvailable(false);
    }
  }, []);

  function toggle() {
    setOff((v) => {
      const next = !v;
      try {
        if (next) localStorage.setItem(OFF_KEY, "1");
        else localStorage.removeItem(OFF_KEY);
      } catch {
        /* storage blocked: the choice lasts for this page only */
      }
      return next;
    });
  }

  useEffect(() => {
    if (!on || !host.current) return;
    const el = host.current;
    let disposed = false;
    let cleanup = () => {};
    // Start once the page is idle, so snow never slows the first paint.
    const idle = (cb: () => void) => {
      if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(cb, { timeout: 1500 });
      else setTimeout(cb, 600);
    };

    idle(() => import("three").then((THREE) => {
      if (disposed) return;
      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: "low-power" });
      } catch {
        return; // no WebGL: no snow
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      renderer.setPixelRatio(dpr);
      renderer.setClearColor(0x000000, 0);
      el.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
      const uniforms = {
        uTime: { value: 0 },
        uSize: { value: new THREE.Vector2(1, 1) },
        uDpr: { value: dpr },
        uWind: { value: 0 },
      };
      const material = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
      let points: InstanceType<typeof THREE.Points> | null = null;

      const build = (w: number, h: number) => {
        // About one flake per 1100 px², capped so phones and large screens stay light.
        const count = Math.round(Math.min(1600, Math.max(260, (w * h) / 1100)));
        const seeds = new Float32Array(count * 4);
        for (let i = 0; i < count; i++) {
          seeds[i * 4] = Math.random();
          seeds[i * 4 + 1] = Math.random();
          // Most flakes are far away; a handful are close.
          seeds[i * 4 + 2] = Math.pow(Math.random(), 1.6);
          seeds[i * 4 + 3] = Math.random();
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("seed", new THREE.BufferAttribute(seeds, 4));
        geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
        if (points) {
          points.geometry.dispose();
          scene.remove(points);
        }
        points = new THREE.Points(geo, material);
        points.frustumCulled = false;
        scene.add(points);
      };

      let lastCount = 0;
      const resize = () => {
        const w = window.innerWidth;
        const h = window.innerHeight;
        renderer.setSize(w, h, false);
        renderer.domElement.style.width = "100%";
        renderer.domElement.style.height = "100%";
        camera.right = w;
        camera.top = h;
        camera.updateProjectionMatrix();
        uniforms.uSize.value.set(w, h);
        const area = Math.round((w * h) / 200000);
        if (area !== lastCount) {
          lastCount = area;
          build(w, h);
        }
      };
      resize();

      // A light breeze that drifts slowly and leans with the pointer.
      let windTarget = 0;
      const onPointer = (e: PointerEvent) => {
        windTarget = (e.clientX / window.innerWidth - 0.5) * 0.8;
      };

      let raf = 0;
      let last = performance.now();
      let time = 0;
      const frame = (now: number) => {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        time += dt;
        uniforms.uTime.value = time;
        const breeze = Math.sin(time * 0.07) * 0.5 + Math.sin(time * 0.23) * 0.2;
        uniforms.uWind.value += (breeze + windTarget - uniforms.uWind.value) * Math.min(1, dt * 0.8);
        renderer.render(scene, camera);
        raf = requestAnimationFrame(frame);
      };
      const start = () => {
        if (raf) return;
        last = performance.now();
        raf = requestAnimationFrame(frame);
      };
      const stop = () => {
        cancelAnimationFrame(raf);
        raf = 0;
      };
      const onVisibility = () => (document.hidden ? stop() : start());

      window.addEventListener("resize", resize);
      window.addEventListener("pointermove", onPointer, { passive: true });
      document.addEventListener("visibilitychange", onVisibility);
      start();

      cleanup = () => {
        stop();
        window.removeEventListener("resize", resize);
        window.removeEventListener("pointermove", onPointer);
        document.removeEventListener("visibilitychange", onVisibility);
        points?.geometry.dispose();
        material.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    }).catch(() => undefined));

    return () => {
      disposed = true;
      cleanup();
    };
  }, [on]);

  if (!available || blocked) return null;
  return (
    <>
      {on && <div ref={host} className="site-snow" aria-hidden="true" />}
      <button
        type="button"
        className={`snow-toggle${off ? "" : " is-on"}`}
        aria-pressed={!off}
        aria-label={off ? "Kar efektini aç" : "Kar efektini kapat"}
        title={off ? "Kar efektini aç" : "Kar efektini kapat"}
        onClick={toggle}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7" />
          <path d="M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5M3.7 10.4l3.4-.9-.9-3.4M20.3 13.6l-3.4.9.9 3.4M3.7 13.6l3.4.9-.9 3.4M20.3 10.4l-3.4-.9.9-3.4" />
          {off && <path d="M3.5 3.5l17 17" stroke="#fff" strokeWidth="4.5" />}
          {off && <path d="M3.5 3.5l17 17" stroke="#b4553c" strokeWidth="2" />}
        </svg>
      </button>
    </>
  );
}
