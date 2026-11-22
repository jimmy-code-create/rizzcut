/**
 * The look pipeline.
 *
 * Content arrives as a 2D canvas (already keyed, if the clip has a chroma key),
 * runs through the clip's ordered effect stack as full-screen WebGL passes, and
 * finishes with one grade pass that samples a 33³ LUT built from the colour
 * controls. The result is a canvas the 2D compositor can draw, so masks,
 * transforms, transitions and blending are untouched.
 *
 * Every shader is deterministic: grain and glitch are seeded from time and pixel
 * position, never from Math.random, so scrubbing and exporting agree.
 */

import { packEffect, resolveEffect } from './effect-catalog.js';
import { gradeEffects, lookLut } from './grade.js';

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const EFFECT_FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform vec2 uRes;
uniform float uTime;
uniform int uType;
uniform vec4 uP;
uniform vec4 uQ;
uniform float uMix;

const float PI = 3.14159265;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec4 samp4(vec2 uv) { return texture2D(uTex, clamp(uv, vec2(0.0), vec2(1.0))); }
vec3 samp(vec2 uv) { return samp4(uv).rgb; }

vec3 blurAt(vec2 uv, float radius) {
  vec2 t = uTexel * max(radius, 0.0);
  vec3 sum = samp(uv) * 0.2;
  sum += samp(uv + vec2(t.x, 0.0)) * 0.12;
  sum += samp(uv - vec2(t.x, 0.0)) * 0.12;
  sum += samp(uv + vec2(0.0, t.y)) * 0.12;
  sum += samp(uv - vec2(0.0, t.y)) * 0.12;
  sum += samp(uv + t * vec2(0.7, 0.7)) * 0.08;
  sum += samp(uv + t * vec2(-0.7, 0.7)) * 0.08;
  sum += samp(uv + t * vec2(0.7, -0.7)) * 0.08;
  sum += samp(uv + t * vec2(-0.7, -0.7)) * 0.08;
  sum += samp(uv + vec2(t.x * 2.0, 0.0)) * 0.03;
  sum += samp(uv - vec2(t.x * 2.0, 0.0)) * 0.03;
  sum += samp(uv + vec2(0.0, t.y * 2.0)) * 0.03;
  sum += samp(uv - vec2(0.0, t.y * 2.0)) * 0.03;
  return sum / 1.12;
}

void main() {
  // An effect pass renders into a framebuffer whose row 0 is the bottom of
  // the image, while the incoming canvas texture has row 0 at the top. Flipping
  // the sampling coordinate cancels the difference, so every pass stores an
  // upright frame and the final grade pass can read it with plain vUv.
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  vec4 src = samp4(uv);
  vec3 c = src.rgb;
  float a = src.a;
  vec3 outColor = c;
  float alphaMul = 1.0;
  float aspect = uRes.x / max(uRes.y, 1.0);

  if (uType == 0) {
    outColor = blurAt(uv, uP.x);
  } else if (uType == 1) {
    outColor = c + (c - blurAt(uv, 1.2)) * uP.x * 2.0;
  } else if (uType == 2) {
    outColor = c + (c - blurAt(uv, max(uP.y, 1.0))) * uP.x * 1.4;
  } else if (uType == 3) {
    vec3 bright = blurAt(uv, max(uP.y, 0.5));
    float l = luma(bright);
    bright *= smoothstep(uP.z, min(1.0, uP.z + 0.35), l);
    outColor = c + bright * uP.x;
  } else if (uType == 4) {
    float ang = radians(uP.y);
    vec2 dir = vec2(cos(ang), sin(ang));
    vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
    float d = length(p - dir * 0.42);
    float leak = smoothstep(0.85, 0.0, d);
    outColor = c + uQ.rgb * leak * uP.x;
  } else if (uType == 5) {
    vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
    float d = length(p) / 0.75;
    float mask = smoothstep(uP.y, uP.y + max(uP.z, 0.01), d);
    outColor = c * (1.0 - uP.x * mask);
  } else if (uType == 6) {
    float n = hash(floor(uv * uRes / max(uP.y, 0.5)));
    outColor = c + (n - 0.5) * uP.x * 0.5;
  } else if (uType == 7) {
    float levels = max(uP.x, 2.0);
    outColor = floor(c * levels + 0.5) / levels;
  } else if (uType == 8) {
    outColor = vec3(step(uP.x, luma(c)));
  } else if (uType == 9) {
    outColor = mix(c, 1.0 - c, uP.x);
  } else if (uType == 10) {
    vec3 duo = mix(uP.rgb, uQ.rgb, clamp(luma(c), 0.0, 1.0));
    outColor = mix(c, duo, uP.w);
  } else if (uType == 11) {
    float lx = luma(samp(uv + vec2(uTexel.x * 1.5, 0.0))) - luma(samp(uv - vec2(uTexel.x * 1.5, 0.0)));
    float ly = luma(samp(uv + vec2(0.0, uTexel.y * 1.5))) - luma(samp(uv - vec2(0.0, uTexel.y * 1.5)));
    float e = clamp(length(vec2(lx, ly)) * 3.5, 0.0, 1.0);
    outColor = mix(c, vec3(e), uP.x);
  } else if (uType == 12) {
    vec3 e = (c - samp(uv - vec2(uTexel.x, uTexel.y) * 2.0)) * 2.0 + 0.5;
    outColor = mix(c, e, uP.x);
  } else if (uType == 13) {
    float size = max(uP.x, 2.0);
    vec2 grid = uv * uRes / size;
    float ang = radians(uP.y);
    mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
    vec2 q = rot * grid;
    vec2 cell = fract(q) - 0.5;
    float d = length(cell);
    float radius = sqrt(clamp(1.0 - luma(c), 0.0, 1.0)) * 0.62;
    float dots = smoothstep(radius, radius - 0.08, d);
    outColor = c * (0.25 + 0.75 * dots);
  } else if (uType == 14) {
    vec2 block = max(vec2(uP.x), vec2(1.0));
    vec2 puv = (floor(uv * uRes / block) + 0.5) * block / uRes;
    outColor = samp(puv);
  } else if (uType == 15) {
    vec2 dir = vec2(cos(radians(uP.y)), sin(radians(uP.y))) * uTexel * uP.x;
    outColor = vec3(samp(uv + dir).r, c.g, samp(uv - dir).b);
  } else if (uType == 16) {
    vec2 p = uv - 0.5;
    p.x *= aspect;
    float r = length(p);
    float ang = atan(p.y, p.x) + radians(uP.y);
    float seg = (PI * 2.0) / max(uP.x, 2.0);
    ang = abs(mod(ang, seg) - seg * 0.5);
    p = vec2(cos(ang), sin(ang)) * r;
    p.x /= aspect;
    outColor = samp(p + 0.5);
  } else if (uType == 17) {
    vec2 m = uv;
    if (uP.x < 0.5) {
      m.x = uv.x < 0.5 ? uv.x : 1.0 - uv.x;
    } else if (uP.x < 1.5) {
      m.y = uv.y < 0.5 ? uv.y : 1.0 - uv.y;
    } else {
      m.x = uv.x < 0.5 ? uv.x : 1.0 - uv.x;
      m.y = uv.y < 0.5 ? uv.y : 1.0 - uv.y;
    }
    outColor = samp(m);
  } else if (uType == 18) {
    vec2 p = uv - 0.5;
    p.x *= aspect;
    float d = length(p);
    float falloff = smoothstep(uP.y, 0.0, d);
    float ang = radians(uP.x) * falloff;
    float ca = cos(ang);
    float sa = sin(ang);
    p = mat2(ca, -sa, sa, ca) * p;
    p.x /= aspect;
    outColor = samp(p + 0.5);
  } else if (uType == 19) {
    vec2 p = uv - 0.5;
    p.x *= aspect;
    float d = length(p);
    float f = smoothstep(uP.y, 0.0, d);
    p *= 1.0 - uP.x * f * 0.6;
    p.x /= aspect;
    outColor = samp(p + 0.5);
  } else if (uType == 20) {
    vec2 p = uv;
    p.x += sin(uv.y * uP.y * 6.2831 + uTime * uP.z * 2.0) * uP.x;
    p.y += cos(uv.x * uP.y * 6.2831 + uTime * uP.z * 2.0) * uP.x * 0.5;
    outColor = samp(p);
  } else if (uType == 21) {
    float frame = floor(uTime * 8.0 * max(uP.y, 0.01));
    float slice = floor(uv.y * max(uP.z, 2.0));
    float r = hash(vec2(slice, frame));
    float shift = (r - 0.5) * 0.25 * uP.x;
    vec2 guv = vec2(fract(uv.x + shift), uv.y);
    float split = 0.01 * uP.x;
    vec3 g = vec3(samp(guv + vec2(split, 0.0)).r, samp(guv).g, samp(guv - vec2(split, 0.0)).b);
    if (hash(vec2(slice * 3.0, frame + 9.0)) > 0.985) g = vec3(0.95);
    outColor = mix(c, g, uP.x);
  } else if (uType == 22) {
    float amt = uP.x;
    float wobble = sin(uv.y * 85.0 + uTime * 7.0) * 0.0012
      + (hash(vec2(floor(uv.y * 160.0), floor(uTime * 12.0))) - 0.5) * 0.004;
    vec2 vuv = vec2(uv.x + wobble * amt, uv.y);
    vec3 v = vec3(samp(vuv + vec2(0.004 * amt, 0.0)).r, samp(vuv).g, samp(vuv - vec2(0.004 * amt, 0.0)).b);
    v *= 0.88 + 0.12 * sin(uv.y * uRes.y * 1.4);
    v += (hash(uv * uRes + uTime) - 0.5) * 0.08 * amt;
    outColor = mix(c, v, amt);
  } else if (uType == 23) {
    float line = 0.5 + 0.5 * sin(uv.y * uRes.y / max(uP.y, 1.0) * PI);
    outColor = mix(c, c * (0.55 + 0.45 * line), uP.x);
  } else if (uType == 24) {
    vec2 dir = vec2(cos(radians(uP.y)), sin(radians(uP.y))) * uTexel * uP.x;
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 7; i++) {
      sum += samp(uv + dir * (float(i) / 6.0 - 0.5));
    }
    outColor = sum / 7.0;
  } else if (uType == 25) {
    vec2 centre = vec2(uP.y, uP.z);
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 6; i++) {
      sum += samp(mix(uv, centre, (float(i) / 5.0) * uP.x * 0.28));
    }
    outColor = sum / 6.0;
  } else if (uType == 26) {
    vec3 stretched = clamp((c - 0.06) / 0.88, 0.0, 1.0);
    outColor = mix(c, stretched, uP.x);
  } else if (uType == 27) {
    vec3 v = c + uP.x;
    v = (v - 0.5) * (1.0 + uP.y) + 0.5;
    v = mix(vec3(luma(v)), v, 1.0 + uP.z);
    outColor = v;
  } else if (uType == 28) {
    outColor = c * pow(2.0, uP.x);
  } else if (uType == 29) {
    outColor = mix(c, vec3(luma(c)), uP.x);
  } else if (uType == 30) {
    vec3 tinted = uQ.rgb * (0.35 + luma(c) * 1.35);
    outColor = mix(c, tinted, uP.x);
  } else if (uType == 31) {
    vec2 dir = vec2(cos(radians(uP.w)), sin(radians(uP.w)));
    float g = clamp(dot(uv - 0.5, dir) + 0.5, 0.0, 1.0);
    outColor = mix(uP.rgb, uQ.rgb, g);
  } else if (uType == 32) {
    outColor = mix(c, uQ.rgb, uP.x);
  } else if (uType == 33) {
    vec2 cell = abs(fract(uv * uRes / max(uP.x, 1.0)) - 0.5);
    float line = smoothstep(0.5 - uP.y / max(uP.x, 1.0), 0.5, max(cell.x, cell.y));
    outColor = mix(c, uQ.rgb, line * 0.85);
  } else if (uType == 34) {
    vec2 p = uv - 0.5;
    p.x *= aspect;
    float d = length(p);
    float glow = smoothstep(uP.y, 0.0, d) * uP.x;
    float streak = smoothstep(0.04, 0.0, abs(p.y)) * smoothstep(0.9, 0.0, abs(p.x)) * uP.x * 0.35;
    outColor = c + uQ.rgb * (glow * 0.8 + streak);
  } else if (uType == 35) {
    vec2 p = (uv - 0.5) / max(uP.x, 0.05) + 0.5 + vec2(uP.y, uP.z);
    outColor = samp(fract(p));
  } else if (uType == 36) {
    vec3 flatColor = floor(c * max(uP.x, 2.0)) / max(uP.x, 2.0);
    float lx = luma(samp(uv + vec2(uTexel.x * 1.5, 0.0))) - luma(samp(uv - vec2(uTexel.x * 1.5, 0.0)));
    float ly = luma(samp(uv + vec2(0.0, uTexel.y * 1.5))) - luma(samp(uv - vec2(0.0, uTexel.y * 1.5)));
    float edge = smoothstep(0.04, 0.18, length(vec2(lx, ly))) * uP.y;
    outColor = mix(flatColor, vec3(0.04), edge);
  } else if (uType == 37) {
    float l = luma(c);
    alphaMul *= smoothstep(uP.x - uP.y, uP.x + uP.y, l);
  } else if (uType == 38) {
    vec2 dir = vec2(cos(radians(uP.y)), sin(radians(uP.y)));
    float edge = dot(uv - 0.5, dir) + 0.5;
    alphaMul *= smoothstep(uP.x - uP.z, uP.x + uP.z, edge);
  } else if (uType == 39) {
    vec2 cell = floor(uv * vec2(max(uP.y, 1.0), max(uP.y, 1.0) / max(aspect, 0.1)));
    alphaMul *= step(hash(cell), uP.x);
  } else if (uType == 40) {
    vec2 sh = vec2(cos(radians(uP.y)), sin(radians(uP.y))) * uP.x / uRes;
    float spread = max(uP.z, 0.5) / uRes.x;
    float sa = samp4(uv + sh).a * 0.4;
    sa += samp4(uv + sh + vec2(spread, 0.0)).a * 0.15;
    sa += samp4(uv + sh - vec2(spread, 0.0)).a * 0.15;
    sa += samp4(uv + sh + vec2(0.0, spread)).a * 0.15;
    sa += samp4(uv + sh - vec2(0.0, spread)).a * 0.15;
    outColor = mix(uQ.rgb, c, a);
    a = max(a, sa * 0.7);
  } else if (uType == 41) {
    vec2 gp = uv * uRes / max(uP.y, 1.0);
    vec2 id = floor(gp);
    vec2 local = fract(gp) - 0.5;
    float r = hash(id);
    local.x += sin(uTime * uP.z + r * 6.2831) * 0.3;
    local.y += cos(uTime * uP.z * 0.7 + r * 4.0) * 0.3;
    float dot = smoothstep(0.32, 0.0, length(local)) * step(r, uP.x);
    outColor = mix(c, uQ.rgb, dot * 0.8);
  } else if (uType == 42) {
    vec2 p = uv - 0.5;
    p.x *= aspect;
    float r = length(p);
    float ang = atan(p.y, p.x) / (PI * 2.0) + 0.5;
    vec2 pol = vec2(ang, clamp(r / 0.75, 0.0, 1.0));
    outColor = mix(c, samp(pol), uP.x);
  } else if (uType == 43) {
    vec2 p = uv - 0.5;
    p.x *= aspect;
    float d = length(p);
    float lens = smoothstep(uP.y, 0.0, d);
    p *= 1.0 - uP.x * lens * 0.45;
    p.x /= aspect;
    outColor = samp(p + 0.5);
  } else if (uType == 44) {
    vec2 dir = vec2(cos(radians(uP.z)), sin(radians(uP.z))) * uTexel * uP.x;
    vec3 sum = c;
    float weight = 1.0;
    for (int i = 1; i < 5; i++) {
      float w = pow(uP.y, float(i));
      sum += samp(uv + dir * float(i)) * w;
      weight += w;
    }
    outColor = sum / weight;
  }

  outColor = mix(c, outColor, clamp(uMix, 0.0, 1.0));
  gl_FragColor = vec4(clamp(outColor, 0.0, 1.0), clamp(a * alphaMul, 0.0, 1.0));
}
`;

const GRADE_FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform sampler2D uLut;
uniform float uLutSize;
uniform vec2 uRes;
uniform float uVignette;
uniform float uVignetteRadius;
uniform float uVignetteSoft;
uniform float uGrain;
uniform float uGrainSize;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

vec3 lutTexel(float r, float g, float b) {
  float size = uLutSize;
  return texture2D(uLut, vec2((r + 0.5) / size, (b * size + g + 0.5) / (size * size))).rgb;
}

void main() {
  vec4 src = texture2D(uTex, vUv);
  vec3 c = clamp(src.rgb, 0.0, 1.0);
  float size = uLutSize;
  vec3 p = c * (size - 1.0);
  vec3 i0 = floor(p);
  vec3 f = p - i0;
  vec3 i1 = min(i0 + 1.0, vec3(size - 1.0));

  vec3 c000 = lutTexel(i0.x, i0.y, i0.z);
  vec3 c100 = lutTexel(i1.x, i0.y, i0.z);
  vec3 c010 = lutTexel(i0.x, i1.y, i0.z);
  vec3 c110 = lutTexel(i1.x, i1.y, i0.z);
  vec3 c001 = lutTexel(i0.x, i0.y, i1.z);
  vec3 c101 = lutTexel(i1.x, i0.y, i1.z);
  vec3 c011 = lutTexel(i0.x, i1.y, i1.z);
  vec3 c111 = lutTexel(i1.x, i1.y, i1.z);

  vec3 c00 = mix(c000, c100, f.x);
  vec3 c10 = mix(c010, c110, f.x);
  vec3 c01 = mix(c001, c101, f.x);
  vec3 c11 = mix(c011, c111, f.x);
  vec3 graded = mix(mix(c00, c10, f.y), mix(c01, c11, f.y), f.z);

  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 q = (vUv - 0.5) * vec2(aspect, 1.0);
  float d = length(q) / 0.75;
  float vig = smoothstep(uVignetteRadius, uVignetteRadius + max(uVignetteSoft, 0.01), d);
  graded *= 1.0 - uVignette * vig;

  if (uGrain > 0.0) {
    graded += (hash(floor(vUv * uRes / max(uGrainSize, 0.5))) - 0.5) * uGrain * 0.35;
  }

  gl_FragColor = vec4(clamp(graded, 0.0, 1.0), src.a);
}
`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`shader: ${log}`);
  }
  return shader;
}

function program(gl, vertSource, fragSource) {
  const prog = gl.createProgram();
  const vert = compile(gl, gl.VERTEX_SHADER, vertSource);
  const frag = compile(gl, gl.FRAGMENT_SHADER, fragSource);
  gl.attachShader(prog, vert);
  gl.attachShader(prog, frag);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`link: ${gl.getProgramInfoLog(prog)}`);
  }
  gl.deleteShader(vert);
  gl.deleteShader(frag);
  const uniforms = {};
  const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i += 1) {
    const info = gl.getActiveUniform(prog, i);
    if (info) uniforms[info.name] = gl.getUniformLocation(prog, info.name);
  }
  return { prog, uniforms };
}

function texture(gl, width, height) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  return tex;
}

function framebuffer(gl, tex) {
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return ok ? fbo : null;
}

export function createLookPipeline({ width, height }) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  let gl = null;
  try {
    gl = canvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
      antialias: false,
      depth: false,
      stencil: false,
    });
  } catch {
    gl = null;
  }

  const noop = {
    available: false,
    canvas,
    apply: () => null,
    dispose: () => {},
    reason: 'WebGL is not available',
  };
  if (!gl) return noop;

  let effectProgram = null;
  let gradeProgram = null;
  try {
    effectProgram = program(gl, VERT, EFFECT_FRAG);
    gradeProgram = program(gl, VERT, GRADE_FRAG);
  } catch (error) {
    console.warn('[motion] look pipeline disabled:', error.message);
    return { ...noop, reason: error.message };
  }

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  const sourceTex = texture(gl, width, height);
  const passTex = [texture(gl, width, height), texture(gl, width, height)];
  const passFbo = [framebuffer(gl, passTex[0]), framebuffer(gl, passTex[1])];
  if (!passFbo[0] || !passFbo[1]) {
    console.warn('[motion] look pipeline disabled: framebuffer incomplete');
    return { ...noop, reason: 'framebuffer incomplete' };
  }

  let lutTexture = null;
  let lutKey = null;
  let lutSize = 0;
  let passIndex = 0;
  let disposed = false;

  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

  function bindQuad(p) {
    gl.useProgram(p.prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    const loc = gl.getAttribLocation(p.prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  }

  function uploadSource(source) {
    gl.bindTexture(gl.TEXTURE_2D, sourceTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  }

  function uploadLut(clip) {
    const key = JSON.stringify([
      clip.grade ?? null,
      clip.curves ?? null,
      clip.wheels ?? null,
      clip.hsl ?? null,
    ]);
    if (key === lutKey && lutTexture) return;
    const data = lookLut(clip);
    lutSize = Math.round(Math.cbrt(data.length / 4));
    if (!lutTexture) lutTexture = gl.createTexture();
    // Upload on its own unit: binding onto the unit the caller just put the
    // source frame on would make the grade pass sample the LUT atlas.
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, lutTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, lutSize, lutSize * lutSize, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.activeTexture(gl.TEXTURE0);
    lutKey = key;
  }

  function runEffect(effect, inputTex) {
    const packed = packEffect(effect);
    if (!packed) return inputTex;
    const target = passIndex;
    passIndex = 1 - passIndex;
    gl.bindFramebuffer(gl.FRAMEBUFFER, passFbo[target]);
    gl.viewport(0, 0, width, height);
    bindQuad(effectProgram);
    const u = effectProgram.uniforms;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, inputTex);
    gl.uniform1i(u.uTex, 0);
    gl.uniform2f(u.uTexel, 1 / width, 1 / height);
    gl.uniform2f(u.uRes, width, height);
    gl.uniform1f(u.uTime, effect._time ?? 0);
    gl.uniform1i(u.uType, packed.shader);
    gl.uniform4f(u.uP, ...packed.p);
    gl.uniform4f(u.uQ, ...packed.q);
    gl.uniform1f(u.uMix, packed.mix);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return passTex[target];
  }

  function apply(source, clip, options = {}) {
    if (disposed || !gl || gl.isContextLost()) return null;
    const time = (options.time ?? 0) / 1000;
    const effects = [
      ...(clip.effects ?? []).filter((effect) => effect && resolveEffect(effect)),
      ...gradeEffects(clip.grade),
    ];

    uploadSource(source);
    passIndex = 0;
    let current = sourceTex;
    for (const effect of effects) {
      current = runEffect({ ...effect, _time: time }, current);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    bindQuad(gradeProgram);
    const u = gradeProgram.uniforms;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, current);
    gl.uniform1i(u.uTex, 0);
    uploadLut(clip);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, lutTexture);
    gl.uniform1i(u.uLut, 1);
    gl.uniform1f(u.uLutSize, lutSize || 33);
    gl.uniform2f(u.uRes, width, height);
    gl.uniform1f(u.uVignette, clip.grade?.vignette ?? 0);
    gl.uniform1f(u.uVignetteRadius, 0.55);
    gl.uniform1f(u.uVignetteSoft, 0.75);
    gl.uniform1f(u.uGrain, clip.grade?.grain ?? 0);
    gl.uniform1f(u.uGrainSize, 1.6);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.activeTexture(gl.TEXTURE0);
    return canvas;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    try {
      gl.deleteBuffer(quad);
      gl.deleteTexture(sourceTex);
      passTex.forEach((tex) => gl.deleteTexture(tex));
      passFbo.forEach((fbo) => gl.deleteFramebuffer(fbo));
      if (lutTexture) gl.deleteTexture(lutTexture);
      gl.deleteProgram(effectProgram.prog);
      gl.deleteProgram(gradeProgram.prog);
    } catch {
      // a lost context is already gone
    }
  }

  return { available: true, canvas, apply, dispose };
}
