import { Suspense, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { resolvedTheme, useSettings } from '../../../state/settings'

const SUBJECT = { calc: '#3445e8', bio: '#0f8f7e', chem: '#d0652a', hist: '#b8407a', lit: '#7458e8', phys: '#2b86c9' }

/**
 * Signature hero: liquid subjects.
 * Twelve glossy metaballs in the six subject colours drift and melt into each other. The cursor is a blob
 * too: nearby blobs are pulled toward it and merge. Press on a blob to grab it, drag and release to throw
 * it (it bounces off the edges); press on empty space to burst them apart.
 * Scroll: act 2 lines them up as a week (each subject with its task drop beneath), act 3 sets them on the
 * twelve hours of a clock, with the current hour's blob larger and pulsing.
 */

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const ease = (t: number) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
const span = (p: number, a: number, b: number) => clamp01((p - a) / (b - a))

export interface SceneProps {
  progress: MutableRefObject<number>
  pointer: MutableRefObject<{ x: number; y: number; active?: boolean }>
  /** pointer press state from the hero: down + time of the last press */
  press?: MutableRefObject<{ down: boolean; t: number }>
  lite: boolean
  onReady?: () => void
}

export default function HeroScene(props: SceneProps) {
  const wrap = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(true)
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: '100px' })
    if (wrap.current) io.observe(wrap.current)
    return () => io.disconnect()
  }, [])
  return (
    <div ref={wrap} className="absolute inset-0" aria-hidden>
      <Canvas resize={{ offsetSize: true }} frameloop={visible ? 'always' : 'never'} dpr={[1, props.lite ? 1.5 : 2]} camera={{ position: [0, 0, 9], fov: 35, near: 0.1, far: 60 }}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance', stencil: false }} onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05 }}>
        <Suspense fallback={null}><Blobs {...props} /></Suspense>
      </Canvas>
    </div>
  )
}


/* ---------- GPU metaballs: ray-marched signed distance field (no CPU geometry) ---------- */
const MAXB = 13
const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`
const FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform vec4 uBalls[${MAXB}];
uniform vec3 uCols[${MAXB}];
uniform mat4 uCamWorld;
uniform mat4 uProjInv;
uniform vec3 uCamPos;
uniform vec3 uLight;
uniform vec3 uCenter;
uniform float uK;
uniform float uDark;

float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float map(vec3 p) {
  float d = 1e5;
  for (int i = 0; i < ${MAXB}; i++) { if (uBalls[i].w <= 0.0) continue; d = smin(d, length(p - uBalls[i].xyz) - uBalls[i].w, uK); }
  return d;
}
vec3 tint(vec3 p) {
  vec3 c = vec3(0.0); float ws = 0.0;
  for (int i = 0; i < ${MAXB}; i++) {
    if (uBalls[i].w <= 0.0) continue;
    float di = length(p - uBalls[i].xyz) - uBalls[i].w;
    float w = exp(-7.0 * max(di, 0.0)) * (di < 0.0 ? 2.0 : 1.0);
    c += uCols[i] * w; ws += w;
  }
  return c / max(ws, 1e-4);
}
vec3 normalAt(vec3 p) {
  const vec2 e = vec2(1.0, -1.0) * 0.0015;
  return normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
}
void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec4 v = uProjInv * vec4(ndc, 1.0, 1.0); v /= v.w;
  vec3 rd = normalize((uCamWorld * vec4(v.xyz, 0.0)).xyz);
  vec3 ro = uCamPos;
  // only march inside a bounding sphere around the field
  vec3 oc = ro - uCenter; float bb = dot(oc, rd), cc = dot(oc, oc) - 5.2 * 5.2, hh = bb * bb - cc;
  if (hh < 0.0) discard;
  hh = sqrt(hh);
  float t = max(-bb - hh, 0.0), tEnd = -bb + hh;
  bool hit = false;
  for (int i = 0; i < 72; i++) {
    float d = map(ro + rd * t);
    if (d < 0.0012) { hit = true; break; }
    t += d * 0.92;
    if (t > tEnd) break;
  }
  if (!hit) discard;
  vec3 p = ro + rd * t, n = normalAt(p), base = tint(p), V = -rd;
  vec3 L = normalize(vec3(0.45, 0.75, 0.55)), H = normalize(L + V);
  float dif = clamp(dot(n, L) * 0.5 + 0.5, 0.0, 1.0);
  float spec = pow(max(dot(n, H), 0.0), 110.0) * 1.25 + pow(max(dot(n, H), 0.0), 14.0) * 0.1;
  vec3 Lc = normalize(uLight - p), Hc = normalize(Lc + V);
  float specC = pow(max(dot(n, Hc), 0.0), 160.0) * 1.5 * exp(-0.12 * length(uLight - p));
  float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
  vec3 env = mix(uDark > 0.5 ? vec3(0.08, 0.09, 0.12) : vec3(0.96, 0.94, 0.9), uDark > 0.5 ? vec3(0.25, 0.28, 0.45) : vec3(0.8, 0.84, 1.0), n.y * 0.5 + 0.5);
  vec3 col = base * (0.32 + 0.8 * dif);
  col += base * 0.18 * pow(1.0 - abs(dot(n, V)), 2.0);        // soft inner glow
  col = mix(col, env, fres * 0.5);                               // glassy rim
  col += vec3(spec + specC);                                     // sharp highlights
  vec3 R = reflect(rd, n);                                       // studio reflections: overhead softbox + side window
  float box = smoothstep(0.5, 0.78, R.y) * smoothstep(0.95, 0.35, abs(R.x + 0.15));
  float side = smoothstep(0.62, 0.9, R.x) * smoothstep(0.55, 0.15, abs(R.y - 0.1));
  col += vec3(box * 0.5 + side * 0.32) * (uDark > 0.5 ? 0.7 : 1.0);
  gl_FragColor = vec4(pow(max(col, 0.0), vec3(1.0 / 2.2)), 1.0);
}`

const COLORS = [SUBJECT.calc, SUBJECT.bio, SUBJECT.chem, SUBJECT.hist, SUBJECT.lit, SUBJECT.phys]
const S = 3.4            // half-size of the metaball field in world units
const CY = 0.55          // the field floats a little above the middle, clear of the headline below

function Blobs({ progress, pointer, press, onReady }: SceneProps) {
  const { camera, size } = useThree()
  useSettings()
  const dark = resolvedTheme() === 'dark'

  // keep the whole field in view on narrow screens
  const aspect = size.width / Math.max(1, size.height)
  const fit = Math.max(1, 1.32 / aspect)

  // one full-screen quad; the blobs are ray-marched on the GPU
  const mat = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: false, toneMapped: false,
    uniforms: {
      uBalls: { value: Array.from({ length: MAXB }, () => new THREE.Vector4()) },
      uCols: { value: Array.from({ length: MAXB }, () => new THREE.Color()) },
      uCamWorld: { value: new THREE.Matrix4() }, uProjInv: { value: new THREE.Matrix4() }, uCamPos: { value: new THREE.Vector3() },
      uLight: { value: new THREE.Vector3(0, 0, 3) }, uCenter: { value: new THREE.Vector3(0, CY, 0) }, uK: { value: 0.55 }, uDark: { value: 0 },
    },
  }), [])
  useEffect(() => () => mat.dispose(), [mat])
  const U = mat.uniforms
  const setBall = (i: number, P: THREE.Vector3, str: number, color: THREE.Color) => {
    (U.uBalls.value[i] as THREE.Vector4).set(P.x, P.y + CY, P.z, str <= 0 ? 0 : str * 1.15 + 0.05)
    ;(U.uCols.value[i] as THREE.Color).copy(color)
  }
  useEffect(() => { onReady?.() }, [onReady])

  const N = 12
  const sim = useMemo(() => ({
    pos: Array.from({ length: N }, (_, i) => new THREE.Vector3(Math.cos(i * 2.1) * 1.6, Math.sin(i * 1.7) * 0.9, Math.sin(i) * 0.6)),
    vel: Array.from({ length: N }, () => new THREE.Vector3()),
    cursor: new THREE.Vector3(0, 0, 0),
    grabbed: -1, wasDown: false, lastPress: 0,
    colors: Array.from({ length: N }, (_, i) => new THREE.Color(COLORS[i % 6]).offsetHSL(0, 0, i >= 6 ? 0.08 : 0)),
    cursorColor: new THREE.Color('#f3efe8'),
    phase: Array.from({ length: N }, (_, i) => [0.31 + i * 0.037, 0.27 + i * 0.029, 0.23 + i * 0.041, i * 1.9]),
  }), [])

  const tmp = useMemo(() => ({ ray: new THREE.Raycaster(), ndc: new THREE.Vector2(), plane: new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), hit: new THREE.Vector3(), home: new THREE.Vector3(), d: new THREE.Vector3() }), [])

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 1 / 30), t = state.clock.elapsedTime, p = progress.current
    const w2 = ease(span(p, 0.14, 0.34)), w3 = ease(span(p, 0.6, 0.8))

    // camera: parallax with the cursor
    camera.position.x = THREE.MathUtils.damp(camera.position.x, pointer.current.x * 0.7, 3, dt)
    camera.position.y = THREE.MathUtils.damp(camera.position.y, CY * 0.4 + pointer.current.y * 0.45, 3, dt)
    camera.position.z = THREE.MathUtils.damp(camera.position.z, 9 * fit, 3, dt)
    camera.lookAt(0, CY * 0.6, 0)

    // cursor point on the z=0 plane (field space), clamped to the field
    tmp.ndc.set(pointer.current.x, pointer.current.y)
    tmp.ray.setFromCamera(tmp.ndc, camera)
    if (tmp.ray.ray.intersectPlane(tmp.plane, tmp.hit)) {
      tmp.hit.y -= CY
      tmp.hit.x = THREE.MathUtils.clamp(tmp.hit.x, -S * 0.8, S * 0.8); tmp.hit.y = THREE.MathUtils.clamp(tmp.hit.y, -S * 0.7, S * 0.7)
    }
    const C = tmp.hit
    // the cursor only acts on the blobs while it's over the field, not down over the headline
    const live = !!pointer.current.active && pointer.current.y > -0.4
    sim.cursor.lerp(C, 1 - Math.exp(-14 * dt))
    ;(U.uLight.value as THREE.Vector3).set(sim.cursor.x, sim.cursor.y + CY, 2.6)
    U.uDark.value = dark ? 1 : 0
    // gooey while free; crisper, more separate shapes in the week and the clock
    U.uK.value = THREE.MathUtils.lerp(0.55, 0.3, Math.max(w2, w3))

    // press handling: grab the nearest blob, or burst if none is near
    const down = !!press?.current.down
    if (press && down && press.current.t !== sim.lastPress) {
      sim.lastPress = press.current.t
      let best = -1, bd = 1.1
      sim.pos.forEach((P, i) => { const d = Math.hypot(P.x - C.x, P.y - C.y); if (d < bd) { bd = d; best = i } })
      if (best >= 0) sim.grabbed = best
      else sim.pos.forEach((P, i) => { tmp.d.subVectors(P, C); const d = tmp.d.length() + 0.25; sim.vel[i].addScaledVector(tmp.d.normalize(), 9 * Math.max(0.15, 1 - d / 5)) })
    }
    if (!down && sim.wasDown) sim.grabbed = -1               // release: the blob keeps its velocity (a throw)
    sim.wasDown = down

    // live clock: which hour position glows
    const hourIdx = new Date().getHours() % 12

    for (let i = 0; i < N; i++) {
      const P = sim.pos[i], V = sim.vel[i], ph = sim.phase[i]
      // act 1: each blob wanders on its own slow Lissajous path
      tmp.home.set(Math.sin(t * ph[0] + ph[3]) * 2.0, Math.cos(t * ph[1] + ph[3] * 1.3) * 1.05, Math.sin(t * ph[2] + ph[3]) * 0.7)
      // act 2: a week; six subjects in a row, each with its task drop beneath
      const col = i % 6, row = i < 6 ? 0 : 1
      tmp.d.set(-2.7 + col * 1.08, row ? -0.12 : 0.62, 0)
      tmp.home.lerp(tmp.d, w2)
      // act 3: the twelve hours of a clock
      const a = Math.PI / 2 - (i / 12) * Math.PI * 2
      tmp.d.set(Math.cos(a) * 1.45, Math.sin(a) * 1.45 - 0.12, 0)
      tmp.home.lerp(tmp.d, w3)

      if (i === sim.grabbed) {
        // held: follow the cursor tightly
        V.x += ((C.x - P.x) * 60 - V.x * 11) * dt; V.y += ((C.y - P.y) * 60 - V.y * 11) * dt; V.z += ((0 - P.z) * 30 - V.z * 8) * dt
      } else {
        // spring toward home; softer while free so thrown blobs travel
        const k = 7 + 9 * Math.max(w2, w3), c = 3.2 + 2 * Math.max(w2, w3)
        V.x += ((tmp.home.x - P.x) * k - V.x * c) * dt; V.y += ((tmp.home.y - P.y) * k - V.y * c) * dt; V.z += ((tmp.home.z - P.z) * k - V.z * c) * dt
        // magnet: blobs near the cursor are pulled into it (they stretch and merge)
        tmp.d.subVectors(C, P); const d = tmp.d.length()
        if (live && d < 1.9 && d > 0.05) V.addScaledVector(tmp.d.multiplyScalar(1 / d), (1 - d / 1.9) * 16 * dt)
      }
      P.addScaledVector(V, dt)
      // bounce off the edges of the field
      const lim = [S * 0.82, S * 0.72, S * 0.5]
      ;(['x', 'y', 'z'] as const).forEach((ax, j) => { if (Math.abs(P[ax]) > lim[j]) { P[ax] = Math.sign(P[ax]) * lim[j]; V[ax] *= -0.7 } })

      // metaball strength: even in the week row, the current hour pulses in the clock
      let str = i < 6 ? 0.62 : 0.46
      str = THREE.MathUtils.lerp(str, i < 6 ? 0.42 : 0.2, w2)
      str = THREE.MathUtils.lerp(str, i === hourIdx ? 0.62 + Math.sin(t * 3) * 0.05 : 0.3, w3)
      setBall(i, P, str, sim.colors[i])
    }
    // the cursor's own blob (smaller, pearly), shrinks while a blob is held
    setBall(12, tmp.d.set(sim.cursor.x, sim.cursor.y, 0), live ? (sim.grabbed >= 0 ? 0.12 : 0.3) : 0, sim.cursorColor)
    // camera matrices for the ray-marcher
    camera.updateMatrixWorld()
    ;(U.uCamWorld.value as THREE.Matrix4).copy(camera.matrixWorld)
    ;(U.uProjInv.value as THREE.Matrix4).copy(camera.projectionMatrixInverse)
    ;(U.uCamPos.value as THREE.Vector3).copy(camera.position)
  })

  return (
    <mesh frustumCulled={false} renderOrder={1}>
      <planeGeometry args={[2, 2]} />
      <primitive object={mat} attach="material" />
    </mesh>
  )
}
