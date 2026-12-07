// WebGL2 Gaussian-splat renderer with an externally supplied draw order.
//
// Same maths as cpurender.js: EWA projection with the 3DGS Jacobian clamp, +0.3 px low-pass,
// 3-sigma quad, alpha = min(0.99, o*exp(power)), discard below 1/255, front-to-back
// "under" blending into a float target (RGBA32F when float blending is available).
// Draw order is GL primitive order, so the same order always yields the same image.

import { NEAR } from './sort.js';

const ROW = 1024; // splats per texture row (3 texels each)

const VS = `#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
uniform usampler2D u_data;
uniform vec3 u_c, u_r, u_u, u_f;
uniform vec2 u_focal, u_size, u_lim;
uniform float u_near;
layout(location = 0) in vec2 a_corner;
layout(location = 1) in uint a_index;
out vec2 v_off;
flat out vec3 v_conic;
flat out vec4 v_col;
void cull() { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); }
void main() {
  int i = int(a_index);
  ivec2 b = ivec2((i % ${ROW}) * 3, i / ${ROW});
  uvec4 t0 = texelFetch(u_data, b, 0);
  uvec4 t1 = texelFetch(u_data, b + ivec2(1, 0), 0);
  uvec4 t2 = texelFetch(u_data, b + ivec2(2, 0), 0);
  vec3 d = uintBitsToFloat(t0.xyz) - u_c;
  float tz = dot(u_f, d);
  if (tz < u_near) { cull(); return; }
  float tx = dot(u_r, d), ty = dot(u_u, d);
  float jx = clamp(tx / tz, -u_lim.x, u_lim.x), jy = clamp(ty / tz, -u_lim.y, u_lim.y);
  vec3 m0 = (u_focal.x / tz) * u_r - (u_focal.x * jx / tz) * u_f;
  vec3 m1 = -(u_focal.y / tz) * u_u + (u_focal.y * jy / tz) * u_f;
  vec4 c03 = uintBitsToFloat(t1);
  vec2 c45 = uintBitsToFloat(t2.xy);
  mat3 S = mat3(c03.x, c03.y, c03.z, c03.y, c03.w, c45.x, c03.z, c45.x, c45.y);
  vec3 s0 = S * m0, s1 = S * m1;
  float a = dot(m0, s0) + 0.3, bb = dot(m0, s1), c = dot(m1, s1) + 0.3;
  float det = a * c - bb * bb;
  if (!(det > 0.0)) { cull(); return; }
  float mid = 0.5 * (a + c);
  float r = ceil(3.0 * sqrt(mid + sqrt(max(0.1, mid * mid - det))));
  vec2 ctr = vec2(0.5 * u_size.x + u_focal.x * tx / tz, 0.5 * u_size.y - u_focal.y * ty / tz);
  vec2 off = a_corner * r;
  vec2 pix = ctr + off;
  gl_Position = vec4(pix.x / u_size.x * 2.0 - 1.0, 1.0 - pix.y / u_size.y * 2.0, 0.0, 1.0);
  v_off = off;
  v_conic = vec3(c / det, -bb / det, a / det);
  uint q = t0.w;
  v_col = vec4(float(q & 255u), float((q >> 8) & 255u), float((q >> 16) & 255u), float(q >> 24)) / 255.0;
}`;

const FS = `#version 300 es
precision highp float;
in vec2 v_off;
flat in vec3 v_conic;
flat in vec4 v_col;
out vec4 o;
void main() {
  float power = -0.5 * (v_conic.x * v_off.x * v_off.x + v_conic.z * v_off.y * v_off.y) - v_conic.y * v_off.x * v_off.y;
  if (power > 0.0) discard;
  float alpha = min(0.99, v_col.a * exp(power));
  if (alpha < 1.0 / 255.0) discard;
  o = vec4(v_col.rgb * alpha, alpha);
}`;

const DVS = `#version 300 es
out vec2 v_uv;
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); v_uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const DFS = `#version 300 es
precision highp float;
uniform sampler2D u_a, u_b;
uniform int u_mode;
uniform vec3 u_bg;
uniform float u_gain;
in vec2 v_uv;
out vec4 o;
vec3 comp(vec4 c) { return c.rgb + (1.0 - c.a) * u_bg; }
void main() {
  vec3 A = comp(texture(u_a, v_uv));
  if (u_mode == 0) { o = vec4(A, 1.0); return; }
  vec3 B = comp(texture(u_b, v_uv));
  if (u_mode == 1) { o = vec4(B, 1.0); return; }
  vec3 d = abs(A - B);
  float m = min(1.0, u_gain * max(d.r, max(d.g, d.b)));
  o = vec4(min(1.0, 2.0 * m), max(0.0, 2.0 * m - 1.0), 0.0, 1.0);
}`;

function compile(gl, vs, fs) {
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    gl.attachShader(prog, sh);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  const loc = {};
  const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const u = gl.getActiveUniform(prog, i); loc[u.name] = gl.getUniformLocation(prog, u.name); }
  return { prog, loc };
}

export class SplatRenderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true, alpha: false });
    if (!gl) throw new Error('WebGL2 is not available in this browser');
    this.gl = gl;
    const cbf = gl.getExtension('EXT_color_buffer_float'), fblend = gl.getExtension('EXT_float_blend');
    this.fmt = cbf && fblend ? { internal: gl.RGBA32F, type: gl.FLOAT, name: 'RGBA32F' }
      : cbf ? { internal: gl.RGBA16F, type: gl.HALF_FLOAT, name: 'RGBA16F' }
      : { internal: gl.RGBA8, type: gl.UNSIGNED_BYTE, name: 'RGBA8' };
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    this.gpu = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    this.splat = compile(gl, VS, FS);
    this.disp = compile(gl, DVS, DFS);
    this.cornerBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cornerBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.slots = {};
    this.targets = {};
    this.N = 0;
  }

  setScene(scene) {
    const gl = this.gl, N = scene.N, H = Math.ceil(N / ROW), W = ROW * 3;
    const buf = new ArrayBuffer(W * H * 16), u32 = new Uint32Array(buf), f32 = new Float32Array(buf), u8 = new Uint8Array(buf);
    for (let i = 0; i < N; i++) {
      const t = ((i / ROW) | 0) * W * 4 + (i % ROW) * 12; // first word of texel 0
      f32[t] = scene.pos[3 * i]; f32[t + 1] = scene.pos[3 * i + 1]; f32[t + 2] = scene.pos[3 * i + 2];
      u8.set(scene.rgba.subarray(4 * i, 4 * i + 4), 4 * (t + 3));
      for (let k = 0; k < 6; k++) f32[t + 4 + k] = scene.cov[6 * i + k];
    }
    if (this.dataTex) gl.deleteTexture(this.dataTex);
    this.dataTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.dataTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32UI, W, H, 0, gl.RGBA_INTEGER, gl.UNSIGNED_INT, u32);
    this.N = N;
    for (const s of Object.values(this.slots)) s.order = null;
  }

  slot(name) {
    if (this.slots[name]) return this.slots[name];
    const gl = this.gl, vao = gl.createVertexArray(), buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cornerBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(1); gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_INT, 0, 0); gl.vertexAttribDivisor(1, 1);
    gl.bindVertexArray(null);
    return (this.slots[name] = { vao, buf, order: null });
  }

  setOrder(name, order) {
    const s = this.slot(name);
    if (s.order === order) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, s.buf);
    gl.bufferData(gl.ARRAY_BUFFER, order, gl.DYNAMIC_DRAW);
    s.order = order;
  }

  target(name, W, H) {
    let t = this.targets[name];
    if (t && t.W === W && t.H === H) return t;
    const gl = this.gl;
    if (t) { gl.deleteFramebuffer(t.fbo); gl.deleteTexture(t.tex); }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texStorage2D(gl.TEXTURE_2D, 1, this.fmt.internal, W, H);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (st !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`framebuffer incomplete (${this.fmt.name})`);
    return (this.targets[name] = { fbo, tex, W, H });
  }

  // Render slot `name` (with its current order) from pose P into target `name`.
  render(name, P, view) {
    const gl = this.gl, t = this.target(name, view.W, view.H), s = this.slot(name), { loc } = this.splat;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.viewport(0, 0, view.W, view.H);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFuncSeparate(gl.ONE_MINUS_DST_ALPHA, gl.ONE, gl.ONE_MINUS_DST_ALPHA, gl.ONE);
    gl.useProgram(this.splat.prog);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.dataTex);
    gl.uniform1i(loc.u_data, 0);
    gl.uniform3fv(loc.u_c, P.c); gl.uniform3fv(loc.u_r, P.r); gl.uniform3fv(loc.u_u, P.u); gl.uniform3fv(loc.u_f, P.f);
    gl.uniform2f(loc.u_focal, view.fx, view.fy);
    gl.uniform2f(loc.u_size, view.W, view.H);
    gl.uniform2f(loc.u_lim, (1.3 * view.W) / 2 / view.fx, (1.3 * view.H) / 2 / view.fy);
    gl.uniform1f(loc.u_near, NEAR);
    gl.bindVertexArray(s.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.N);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return t;
  }

  // Read target back as Float32Array RGB (rows top to bottom), composited over bg.
  read(name, bg) {
    const gl = this.gl, t = this.targets[name], n = t.W * t.H;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    let px;
    if (this.fmt.name === 'RGBA8') { const b = new Uint8Array(4 * n); gl.readPixels(0, 0, t.W, t.H, gl.RGBA, gl.UNSIGNED_BYTE, b); px = Float32Array.from(b, (v) => v / 255); }
    else { px = new Float32Array(4 * n); gl.readPixels(0, 0, t.W, t.H, gl.RGBA, gl.FLOAT, px); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const img = new Float32Array(3 * n);
    for (let y = 0; y < t.H; y++) {
      const src = (t.H - 1 - y) * t.W, dst = y * t.W;
      for (let x = 0; x < t.W; x++) {
        const s = 4 * (src + x), d = 3 * (dst + x), T = 1 - px[s + 3];
        img[d] = px[s] + T * bg[0]; img[d + 1] = px[s + 1] + T * bg[1]; img[d + 2] = px[s + 2] + T * bg[2];
      }
    }
    return img;
  }

  // Convenience for experiments: upload order, render, read back.
  image(name, order, P, view, bg) { this.setOrder(name, order); this.render(name, P, view); return this.read(name, bg); }

  // Draw targets a/b into the canvas: panel 0 = a, panel 1 = b, panel 2 = error heat-map.
  present(a, b, { bg, gain = 4, panelW, panelH }) {
    const gl = this.gl, { loc } = this.disp, ta = this.targets[a], tb = this.targets[b];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(this.disp.prog);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ta.tex); gl.uniform1i(loc.u_a, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tb.tex); gl.uniform1i(loc.u_b, 1);
    gl.uniform3fv(loc.u_bg, bg); gl.uniform1f(loc.u_gain, gain);
    for (let k = 0; k < 3; k++) {
      gl.viewport(k * panelW, 0, panelW, panelH);
      gl.uniform1i(loc.u_mode, k);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }
}
