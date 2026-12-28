import { useEffect, useRef } from "react";

import { observeResize } from "~/lib/observeResize";

// Port of the Midnight Drift plugin's shader: a liquid topographic map over flat navy, with blue
// gas glowing along the foot. A theme turns it on by setting --drift-scene: 1.
const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

// Distances are in CSS pixels and y runs down from the top, as in the original.
const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size;
uniform float ratio;
uniform float time;
out vec4 color;

float hash(float x, float y) { return fract(sin(x * 127.1 + y * 311.7) * 43758.5453); }

float flow(float x, float y, float spin) {
  float ix = floor(x), iy = floor(y), fx = x - ix, fy = y - iy;
  float c[4];
  for (int i = 0; i < 4; i++) {
    float cx = float(i & 1), cy = float(i >> 1);
    float h = hash(ix + cx, iy + cy) * 6.2832;
    float turn = h + spin * (0.6 + 0.8 * fract(h * 7.3));
    c[i] = cos(turn) * (fx - cx) + sin(turn) * (fy - cy);
  }
  float sx = fx * fx * fx * (fx * (fx * 6.0 - 15.0) + 10.0);
  float sy = fy * fy * fy * (fy * (fy * 6.0 - 15.0) + 10.0);
  return mix(mix(c[0], c[1], sx), mix(c[2], c[3], sx), sy);
}

vec2 lamp(float u) {
  float heart = 0.5 + 0.03 * sin(time * 0.037);
  float near = 0.0;
  for (int n = 0; n < 5; n++) {
    float i = float(n);
    float a = hash(i, 3.0) * 6.2832, b = hash(i, 9.0) * 6.2832;
    float at = heart + (i - 2.0) * 0.15 + 0.06 * sin(time * (0.053 + i * 0.0071) + a) + 0.03 * sin(time * (0.091 - i * 0.0053) + b);
    float breath = 0.75 + 0.25 * sin(time * (0.081 + i * 0.0087) + b * 1.7);
    float d = (u - at) / (0.085 + 0.03 * hash(i, 5.0));
    near += breath * exp(-d * d) * (1.0 - 0.13 * (i - 2.0) * (i - 2.0));
  }
  float e = (u - heart) / 0.4;
  return vec2(1.0 - exp(-near * 1.1), exp(-e * e));
}

float liquid(vec2 p, float lift) {
  float sx = p.x + 70.0 * sin(time * 0.042);
  float sy = p.y + 56.0 * cos(time * 0.042);
  float u = flow(p.x / 520.0 + 4.3, p.y / 520.0 + 1.7, time * 0.03);
  float hills = flow(sx / 300.0 + u * 0.55 + 9.1, sy / 235.0 - u * 0.55 + 3.4, time * 0.022);
  float ripple = flow(sx / 125.0 + 31.7, sy / 125.0 + 17.3, time * 0.026);
  return hills + u * 0.35 + ripple * 0.17 + lift;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x / ratio, size.y - gl_FragCoord.y / ratio);
  float up = gl_FragCoord.y / ratio / size.y; // 0 at the foot
  vec2 uv = vec2(p.x / size.x, p.y / size.y);

  float glow = 0.0;
  if (up < 0.2) {
    float curl = flow(p.x / 340.0, p.y / 260.0 - time * 0.03, time * 0.1);
    vec2 l = lamp(uv.x + curl * 0.035);
    float light = l.y * 0.42 + l.x * 0.58;
    float top = (0.056 + 0.026 * l.y + 0.041 * l.x) * (1.0 + curl * 0.3);
    float rise = clamp(1.0 - up / top, 0.0, 1.0);
    glow = rise * rise * (3.0 - 2.0 * rise) * (0.45 + 0.55 * rise) * light;
  }

  float h = liquid(p, exp(-up * 3.4) * lamp(uv.x).y * 0.12);
  float pace = max(length(vec2(dFdx(h), dFdy(h))) * ratio * 7.0, 0.00001);
  float k = fract(h * 7.0);
  float away = min(k, 1.0 - k) / pace;
  float line = 1.0 - smoothstep(0.0, 0.35 + 0.75 / ratio, away);
  // Faint at the top, a fifth of that at the foot.
  float ink = line * mix(0.028, 0.14, clamp(up, 0.0, 1.0));

  float grain = (hash(gl_FragCoord.x, gl_FragCoord.y) - 0.5) * 0.006 * smoothstep(0.0, 0.03, glow);
  float full_ = glow * glow;
  vec3 base = vec3(
    mix(0.0, mix(0.01, 0.14, full_), glow),
    mix(0.015, mix(0.36, 0.74, full_), glow),
    mix(0.082, 1.0, glow * (1.45 - 0.45 * glow))) + grain;
  color = vec4(clamp(mix(base, vec3(1.0), ink), 0.0, 1.0), 1.0);
}`;

export function DriftScene() {
  const ref = useRef<HTMLCanvasElement>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- drives the canvas animation frame loop
  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext("webgl2", { antialias: false, powerPreference: "low-power" });
    if (!canvas || !gl) return;

    let size: WebGLUniformLocation | null = null;
    let time: WebGLUniformLocation | null = null;
    // Runs again when the graphics process restarts, which drops the program.
    const prepare = () => {
      const program = gl.createProgram();
      for (const [type, source] of [
        [gl.VERTEX_SHADER, VERTEX],
        [gl.FRAGMENT_SHADER, FRAGMENT],
      ] as const) {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
      // Bound first: a call named use* reads as a React hook.
      const activate = gl.useProgram.bind(gl);
      activate(program);
      size = gl.getUniformLocation(program, "size");
      time = gl.getUniformLocation(program, "time");
      gl.uniform1f(gl.getUniformLocation(program, "ratio"), 1);
      return true;
    };
    if (!prepare()) return;

    const root = document.documentElement;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    // Set from the performance controls; 0 holds one picture.
    const rate = () => Math.max(0, Number(root.dataset.perfScene ?? 10));
    const idleAfter = () => Number(root.dataset.perfIdle ?? 60) * 1000;

    let frame = 0;
    let timer = 0;
    // Zero while the theme hides the scene.
    let width = 0;
    let height = 0;
    // Only runs while drawing, so a paused scene carries on from its picture instead of jumping.
    let clock = 0;
    let lastInput = performance.now();

    const paint = () => {
      if (width === 0 || height === 0 || gl.isContextLost()) return;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
      gl.uniform2f(size, width, height);
      gl.uniform1f(time, still.matches ? 0 : clock);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const moving = () =>
      width > 0 &&
      rate() > 0 &&
      !still.matches &&
      document.hasFocus() &&
      (idleAfter() <= 0 || performance.now() - lastInput <= idleAfter());
    // Waits on a timer, not on every display refresh, and sets none while the scene rests.
    const wake = () => {
      if (timer !== 0 || frame !== 0 || !moving()) return;
      timer = window.setTimeout(() => {
        timer = 0;
        frame = requestAnimationFrame(() => {
          frame = 0;
          if (!moving()) return;
          clock += 1 / rate();
          paint();
          wake();
        });
      }, 1000 / rate());
    };
    const repaint = () => {
      paint();
      wake();
    };
    const touched = () => {
      lastInput = performance.now();
      wake();
    };
    const lost = (event: Event) => event.preventDefault();
    const restored = () => {
      if (prepare()) repaint();
    };

    const inputs = ["pointermove", "pointerdown", "keydown", "wheel", "focus"] as const;
    for (const input of inputs)
      window.addEventListener(input, touched, { capture: true, passive: true });
    still.addEventListener("change", repaint);
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    const controls = new MutationObserver(repaint);
    controls.observe(root, { attributeFilter: ["data-perf-scene", "data-perf-idle"] });
    // Also reports the first layout, and a theme showing or hiding the scene.
    const stopLayout = observeResize(canvas, () => {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      repaint();
    });
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      stopLayout();
      controls.disconnect();
      still.removeEventListener("change", repaint);
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
      for (const input of inputs) window.removeEventListener(input, touched, { capture: true });
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" data-drift-scene="" />;
}
