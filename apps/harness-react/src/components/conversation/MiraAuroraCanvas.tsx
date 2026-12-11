/*
 * Ported from Vue Bits Aurora (https://github.com/DavidHDev/vue-bits),
 * commit 15416786da0a39a844c95b06e324fa8b78cd3251.
 * MIT + Commons Clause v1.0; license and adaptation notes:
 * ../../../../third-party-licenses/vue-bits/
 */
import { useEffect, useRef } from 'react'

const MAX_STOPS = 5
const INTRO_SECONDS = 2.4

const VERTEX = `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`

const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uResolution;
uniform float uTime;
uniform vec3 uStops[${MAX_STOPS}];
uniform int uStopCount;
uniform float uAmplitude;
uniform float uBlend;
uniform float uHeight;
uniform float uScale;
uniform float uGlow;
uniform float uBrightness;
uniform int uLayers;
uniform float uFlip;
uniform float uReveal;
uniform float uOpacity;
uniform float uLightMode;
out vec4 outColor;

vec3 permute(vec3 x) {
  return mod(((x * 34.0) + 1.0) * x, 289.0);
}

float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

float smootherstep(float edge0, float edge1, float x) {
  float t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

vec3 oklabToLinear(vec3 c) {
  float l = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
  float m = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
  float s = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
  l = l * l * l;
  m = m * m * m;
  s = s * s * s;
  return vec3(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  );
}

vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

vec3 ramp(float t) {
  float x = clamp(t, 0.0, 1.0) * float(uStopCount - 1);
  int i = int(min(floor(x), float(uStopCount - 2)));
  float f = x - float(i);
  f = f * f * (3.0 - 2.0 * f);
  vec3 lch = mix(uStops[i], uStops[i + 1], f);
  lch.x = mix(lch.x, min(lch.x, 0.7), uLightMode);
  return toSrgb(oklabToLinear(vec3(lch.x, lch.y * cos(lch.z), lch.y * sin(lch.z))));
}

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  float y = 1.0 - frag.y / uResolution.y;
  y = mix(y, 1.0 - y, uFlip);
  float u = frag.x / uResolution.x;
  float X = (frag.x - uResolution.x * 0.5) / uResolution.y;
  float t = uTime;

  vec3 glow = vec3(0.0);
  float cover = 0.0;
  for (int k = 0; k < 2; k++) {
    if (k >= uLayers) break;
    float layer = float(k);
    float seed = layer * 13.7;
    float pace = t * (1.0 - layer * 0.18);
    float warp = snoise(vec2(X * 0.45 * uScale + pace * 0.02 + seed, pace * 0.05 + seed));
    float wave = snoise(vec2(X * 0.75 * uScale + warp * 0.35 - pace * 0.03 + seed, pace * 0.07 - seed)) * 0.72
      + snoise(vec2(X * 1.6 * uScale + warp * 0.5 + pace * 0.04 - seed, pace * 0.1 + seed * 0.5)) * 0.28;
    float hem = uHeight + layer * 0.07 + wave * 0.15 * uAmplitude;
    hem = mix(-0.25, hem, uReveal);

    float soft = (0.04 + uBlend * 0.16) * (1.0 + layer * 0.9);
    float rise = hem - y;
    float low = -soft - uGlow * 0.14;
    float high = 0.26 + soft * 0.6;
    float body = pow(smootherstep(low, high, rise), 1.5 + uGlow * 0.6);
    float lobes = 0.86 + 0.14 * snoise(vec2(X * 0.9 * uScale - pace * 0.025 + seed, y * 0.3 + pace * 0.04));
    float alpha = body * lobes * (layer < 0.5 ? 1.0 : 0.32 / layer);

    vec3 tint = ramp(u + 0.05 * sin(pace * 0.08 + layer * 2.3) + layer * 0.1 + max(rise, 0.0) * 0.05);
    glow = 1.0 - (1.0 - glow) * (1.0 - tint * alpha);
    cover = 1.0 - (1.0 - cover) * (1.0 - alpha);
  }

  float fade = smootherstep(0.0, 0.7, uReveal) * uOpacity;
  float strength = clamp(uBrightness, 0.0, 2.0);
  glow *= fade * min(strength, 1.0);
  cover *= fade * min(strength, 1.0);
  glow = 1.0 - pow(1.0 - glow, vec3(max(strength, 1.0)));
  float dither = (hash(frag) - 0.5) / 255.0;

  if (uLightMode > 0.5) {
    vec3 tint = cover > 0.0001 ? glow / cover : vec3(0.0);
    cover *= smootherstep(0.0, 0.25, cover);
    float alpha = cover * 0.7;
    outColor = vec4(tint * alpha + dither, clamp(alpha + dither, 0.0, 1.0));
    return;
  }
  outColor = vec4(glow + dither, clamp(cover + dither, 0.0, 1.0));
}`

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

const toOklch = (rgb: number[]): number[] => {
  const [red, green, blue] = rgb.map(channel => (channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4)))
  const l = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue)
  const m = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue)
  const s = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue)
  const lab = [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
  return [lab[0], Math.hypot(lab[1], lab[2]), Math.atan2(lab[2], lab[1])]
}

const unwrapHues = (stops: number[][]): number[][] => {
  const known = stops.findIndex(stop => stop[1] > 0.02)
  const anchor = known === -1 ? 0 : stops[known][2]
  let previous = anchor
  return stops.map(stop => {
    let hue = stop[1] > 0.02 ? stop[2] : previous
    while (hue - previous > Math.PI) hue -= Math.PI * 2
    while (hue - previous < -Math.PI) hue += Math.PI * 2
    previous = hue
    return [stop[0], stop[1], hue]
  })
}

const compile = (gl: WebGL2RenderingContext, type: number, source: string) => {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader
  gl.deleteShader(shader)
  return null
}

const link = (gl: WebGL2RenderingContext) => {
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX)
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT)
  const program = gl.createProgram()
  if (!vertex || !fragment || !program) return null
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  gl.bindAttribLocation(program, 0, 'aPosition')
  gl.linkProgram(program)
  gl.deleteShader(vertex)
  gl.deleteShader(fragment)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    return null
  }
  const uniforms: Record<string, WebGLUniformLocation | null> = {}
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS)
  for (let index = 0; index < count; index++) {
    const info = gl.getActiveUniform(program, index)
    if (info) uniforms[info.name.replace('[0]', '')] = gl.getUniformLocation(program, info.name)
  }
  return { program, uniforms }
}

export type MiraAuroraSettings = { colorStops: string[]; lightMode: boolean; speed?: number; brightness?: number; opacity?: number; layers?: number; processing?: boolean }

export function MiraAuroraCanvas({ settings, onUnavailable }: { settings: MiraAuroraSettings; onUnavailable?: () => void }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const latest = useRef(settings)
  latest.current = settings
  const unavailable = useRef(onUnavailable)
  unavailable.current = onUnavailable
  const wake = useRef<(() => void) | null>(null)
  useEffect(() => { wake.current?.() }, [settings])
  useEffect(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    const gl = canvas?.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false })
    if (!container || !canvas || !gl) { unavailable.current?.(); return }
    const program = link(gl)
    if (!program) { unavailable.current?.(); return }
    const uniforms = program.uniforms
    const buffer = gl.createBuffer()
    const vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const cache = new Map<string, number[]>()
    const parse = (value: string): number[] => {
      const cached = cache.get(value)
      if (cached) return cached
      let rgb = [1, 1, 1]
      if (probe) {
        probe.clearRect(0, 0, 1, 1)
        probe.fillStyle = '#ffffff'
        probe.fillStyle = value
        probe.fillRect(0, 0, 1, 1)
        const [red, green, blue] = probe.getImageData(0, 0, 1, 1).data
        rgb = [red / 255, green / 255, blue / 255]
      }
      cache.set(value, rgb)
      return rgb
    }
    const palette = new Float32Array(MAX_STOPS * 3)
    const state = { clock: 0, reveal: motion?.matches ? 1 : 0 }
    let raf = 0
    let last = 0
    let visible = true
    const render = () => {
      const current = latest.current
      const stops = current.colorStops.slice(0, MAX_STOPS)
      unwrapHues(stops.map(value => toOklch(parse(value)))).forEach((stop, index) => palette.set(stop, index * 3))
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.useProgram(program.program)
      gl.bindVertexArray(vao)
      gl.uniform2f(uniforms.uResolution, canvas.width, canvas.height)
      gl.uniform1f(uniforms.uTime, state.clock)
      gl.uniform3fv(uniforms.uStops, palette)
      gl.uniform1i(uniforms.uStopCount, stops.length)
      gl.uniform1f(uniforms.uAmplitude, 1)
      gl.uniform1f(uniforms.uBlend, 0.6)
      gl.uniform1f(uniforms.uHeight, 0.62)
      gl.uniform1f(uniforms.uScale, 0.95)
      gl.uniform1f(uniforms.uGlow, 0.55)
      gl.uniform1f(uniforms.uBrightness, current.brightness ?? 0.85)
      gl.uniform1i(uniforms.uLayers, clamp(Math.round(current.layers ?? 2), 1, 2))
      gl.uniform1f(uniforms.uFlip, 1)
      gl.uniform1f(uniforms.uReveal, 1 - Math.pow(1 - state.reveal, 3))
      gl.uniform1f(uniforms.uOpacity, clamp(current.opacity ?? 1, 0, 1))
      gl.uniform1f(uniforms.uLightMode, current.lightMode ? 1 : 0)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    const frame = (now: number) => {
      raf = 0
      if (!visible || document.hidden) return
      const current = latest.current
      const dt = last ? clamp((now - last) / 1000, 0.0005, 0.05) : 1 / 60
      last = now
      const speed = (current.speed ?? 0.6) * (current.processing ? 1.6 : 1)
      state.clock += dt * speed * (motion?.matches ? 0 : 1)
      if (motion?.matches || state.reveal >= 1) state.reveal = 1
      else state.reveal = Math.min(1, state.reveal + dt / INTRO_SECONDS)
      render()
      if (!motion?.matches || state.reveal < 1) raf = requestAnimationFrame(frame)
    }
    const wakeNow = () => {
      if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame)
    }
    wake.current = () => { if (!raf) render(); wakeNow() }
    const resize = () => {
      const width = Math.max(1, container.clientWidth)
      const height = Math.max(1, container.clientHeight)
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.max(1, Math.round(width * ratio))
      canvas.height = Math.max(1, Math.round(height * ratio))
      render()
      wakeNow()
    }
    const onVisibility = () => { last = 0; wakeNow() }
    const onMotion = () => { last = 0; if (motion?.matches) { state.reveal = 1; render() } else wakeNow() }
    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(container)
    const intersection = new IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting)
      if (visible) { last = 0; wakeNow() }
    })
    intersection.observe(container)
    document.addEventListener('visibilitychange', onVisibility)
    motion?.addEventListener?.('change', onMotion)
    resize()
    return () => {
      wake.current = null
      cancelAnimationFrame(raf)
      resizeObserver.disconnect()
      intersection.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      motion?.removeEventListener?.('change', onMotion)
      gl.deleteProgram(program.program)
      gl.deleteBuffer(buffer)
      gl.deleteVertexArray(vao)
      if (!canvas.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }, [])
  return <div ref={containerRef} className="mira-aurora" aria-hidden="true"><canvas ref={canvasRef} /></div>
}
