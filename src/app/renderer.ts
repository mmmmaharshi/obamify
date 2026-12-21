import type { RgbImage } from "../core/png.ts";
import type { SeedColor, SeedPos } from "./morph_sim.ts";

const VERT_FULLSCREEN = `#version 300 es
precision highp float;
void main() {
  vec2 pos;
  if (gl_VertexID == 0) pos = vec2(-1.0, 1.0);
  else if (gl_VertexID == 1) pos = vec2(1.0, 1.0);
  else if (gl_VertexID == 2) pos = vec2(-1.0, -1.0);
  else pos = vec2(1.0, -1.0);
  gl_Position = vec4(pos, 0.0, 1.0);
}`;

const VERT_SPLAT = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D seed_tex;
uniform vec2 size;
flat out vec4 v_color;
void main() {
  uint seed_id = uint(gl_VertexID);
  int seed_x = int(seed_id % 1024u);
  int seed_y = int(seed_id / 1024u);
  vec2 p = texelFetch(seed_tex, ivec2(seed_x, seed_y), 0).rg;
  float x = ((p.x + 0.5) / size.x) * 2.0 - 1.0;
  float y = ((p.y + 0.5) / size.y) * 2.0 - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
  gl_PointSize = 1.0;
  v_color = vec4(
    float(seed_id & 0xFFu) / 255.0,
    float((seed_id >> 8u) & 0xFFu) / 255.0,
    float((seed_id >> 16u) & 0xFFu) / 255.0,
    float((seed_id >> 24u) & 0xFFu) / 255.0
  );
}`;

const FRAG_SPLAT_OUT = `#version 300 es
precision highp float;
flat in vec4 v_color;
out vec4 out_color;
void main() { out_color = v_color; }`;

const FRAG_JFA = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D seed_tex;
uniform highp sampler2D src_ids;
uniform ivec2 size;
uniform int step;
out vec4 out_color;

vec2 load_seed_pos(uint seed_id) {
  int seed_x = int(seed_id % 1024u);
  int seed_y = int(seed_id / 1024u);
  return texelFetch(seed_tex, ivec2(seed_x, seed_y), 0).rg;
}
float dist2(vec2 a, vec2 b) { vec2 d = a - b; return dot(d, d); }
uint decode_id(vec4 rgba) {
  uint r = uint(rgba.r * 255.0 + 0.5);
  uint g = uint(rgba.g * 255.0 + 0.5);
  uint b = uint(rgba.b * 255.0 + 0.5);
  uint a = uint(rgba.a * 255.0 + 0.5);
  return r | (g << 8u) | (b << 16u) | (a << 24u);
}
void main() {
  ivec2 gid = ivec2(gl_FragCoord.xy);
  if (gid.x >= size.x || gid.y >= size.y) {
    out_color = vec4(1.0, 1.0, 1.0, 1.0);
    return;
  }
  vec2 p = vec2(gid);
  vec4 center_rgba = texelFetch(src_ids, gid, 0);
  uint best_id = decode_id(center_rgba);
  float best_d2 = 1.0e30;
  if (best_id != 0xffffffffu) { best_d2 = dist2(p, load_seed_pos(best_id)); }
  int s = step;
  ivec2 offs[8] = ivec2[8](
    ivec2(s, 0), ivec2(-s, 0), ivec2(0, s), ivec2(0, -s),
    ivec2(s, s), ivec2(s, -s), ivec2(-s, s), ivec2(-s, -s)
  );
  for (int i = 0; i < 8; i++) {
    ivec2 q = gid + offs[i];
    if (q.x < 0 || q.y < 0 || q.x >= size.x || q.y >= size.y) continue;
    uint cand = decode_id(texelFetch(src_ids, q, 0));
    if (cand != 0xffffffffu) {
      float d2 = dist2(p, load_seed_pos(cand));
      if (d2 < best_d2) { best_d2 = d2; best_id = cand; }
    }
  }
  out_color = vec4(
    float(best_id & 0xFFu) / 255.0,
    float((best_id >> 8u) & 0xFFu) / 255.0,
    float((best_id >> 16u) & 0xFFu) / 255.0,
    float((best_id >> 24u) & 0xFFu) / 255.0
  );
}`;

const FRAG_SHADE = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D ids;
uniform highp sampler2D color_tex;
uniform highp sampler2D photo_tex;
uniform vec2 size;
uniform float photo_mix;
out vec4 out_color;

uint decode_id(vec4 rgba) {
  uint r = uint(rgba.r * 255.0 + 0.5);
  uint g = uint(rgba.g * 255.0 + 0.5);
  uint b = uint(rgba.b * 255.0 + 0.5);
  uint a = uint(rgba.a * 255.0 + 0.5);
  return r | (g << 8u) | (b << 16u) | (a << 24u);
}
void main() {
  ivec2 gid = ivec2(gl_FragCoord.xy);
  uint id = decode_id(texelFetch(ids, gid, 0));
  vec4 rgba;
  if (id == 0xffffffffu) {
    rgba = vec4(0.0, 0.0, 0.0, 1.0);
  } else {
    ivec2 c = ivec2(int(id % 1024u), int(id / 1024u));
    rgba = texelFetch(color_tex, c, 0);
  }
  vec2 uv = (vec2(gid) + 0.5) / size;
  vec4 photo = texture(photo_tex, uv);
  out_color = mix(rgba, photo, photo_mix);
}`;

const FRAG_BLIT = `#version 300 es
precision highp float;
uniform highp sampler2D tex;
in vec2 v_uv;
out vec4 out_color;
void main() { out_color = texture(tex, v_uv); }`;

const VERT_BLIT = `#version 300 es
precision highp float;
out vec2 v_uv;
void main() {
  vec2 pos;
  if (gl_VertexID == 0) pos = vec2(-1.0, 1.0);
  else if (gl_VertexID == 1) pos = vec2(1.0, 1.0);
  else if (gl_VertexID == 2) pos = vec2(-1.0, -1.0);
  else pos = vec2(1.0, -1.0);
  gl_Position = vec4(pos, 0.0, 1.0);
  v_uv = vec2(pos.x * 0.5 + 0.5, 1.0 - (pos.y * 0.5 + 0.5));
}`;

interface Target {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
}

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`shader compile failed: ${log}`);
  }
  return sh;
}

function link(
  gl: WebGL2RenderingContext,
  vsSrc: string,
  fsSrc: string,
): WebGLProgram {
  const vs = compile(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`program link failed: ${log}`);
  }
  return prog;
}

export class Renderer {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext;
  width: number;
  height: number;
  private seedCount = 0;
  private idsA!: Target;
  private idsB!: Target;
  private color!: Target;
  private seedTex: WebGLTexture | null = null;
  private colorLookupTex: WebGLTexture | null = null;
  private photoTex: WebGLTexture | null = null;
  private splatProg: WebGLProgram;
  private jfaProg: WebGLProgram;
  private shadeProg: WebGLProgram;
  private blitProg: WebGLProgram;
  private preview: { width: number; height: number; data: Uint8Array } | null = null;

  constructor(canvas: HTMLCanvasElement, width: number, height: number) {
    this.canvas = canvas;
    this.width = width;
    this.height = height;
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error("WebGL2 not available");
    this.gl = gl;
    canvas.width = width;
    canvas.height = height;
    this.splatProg = link(gl, VERT_SPLAT, FRAG_SPLAT_OUT);
    this.jfaProg = link(gl, VERT_FULLSCREEN, FRAG_JFA);
    this.shadeProg = link(gl, VERT_FULLSCREEN, FRAG_SHADE);
    this.blitProg = link(gl, VERT_BLIT, FRAG_BLIT);
    this.createTargets();
  }

  private createTarget(): Target {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      this.width,
      this.height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
    );
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fbo };
  }

  private deleteTarget(t: Target | undefined): void {
    if (!t) return;
    this.gl.deleteFramebuffer(t.fbo);
    this.gl.deleteTexture(t.tex);
  }

  private createTargets(): void {
    const gl = this.gl;
    this.deleteTarget(this.idsA);
    this.deleteTarget(this.idsB);
    this.deleteTarget(this.color);
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.idsA = this.createTarget();
    this.idsB = this.createTarget();
    this.color = this.createTarget();
    gl.viewport(0, 0, this.width, this.height);
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.createTargets();
    this.preview = null;
  }

  setSeeds(seedCount: number, seeds: SeedPos[], colors: SeedColor[]): void {
    this.seedCount = seedCount;
    const gl = this.gl;
    if (this.seedTex) gl.deleteTexture(this.seedTex);
    if (this.colorLookupTex) gl.deleteTexture(this.colorLookupTex);

    const texHeight = Math.max(1, Math.ceil(seedCount / 1024));
    this.seedTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.seedTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const seedData = new Float32Array(1024 * texHeight * 2);
    for (let i = 0; i < seeds.length; i++) {
      seedData[i * 2] = seeds[i].x;
      seedData[i * 2 + 1] = seeds[i].y;
    }
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RG32F,
      1024,
      texHeight,
      0,
      gl.RG,
      gl.FLOAT,
      seedData,
    );

    this.colorLookupTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.colorLookupTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const colorData = new Float32Array(1024 * texHeight * 4);
    for (let i = 0; i < colors.length; i++) {
      const rgba = colors[i].rgba;
      colorData[i * 4] = rgba[0];
      colorData[i * 4 + 1] = rgba[1];
      colorData[i * 4 + 2] = rgba[2];
      colorData[i * 4 + 3] = rgba[3];
    }
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA32F,
      1024,
      texHeight,
      0,
      gl.RGBA,
      gl.FLOAT,
      colorData,
    );
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  setPhoto(img: RgbImage | null): void {
    const gl = this.gl;
    if (!img) {
      if (this.photoTex) gl.deleteTexture(this.photoTex);
      this.photoTex = null;
      return;
    }
    if (!this.photoTex) this.photoTex = gl.createTexture()!;
    const rgba = new Uint8Array(img.width * img.height * 4);
    for (let i = 0; i < img.width * img.height; i++) {
      rgba[i * 4] = img.data[i * 3];
      rgba[i * 4 + 1] = img.data[i * 3 + 1];
      rgba[i * 4 + 2] = img.data[i * 3 + 2];
      rgba[i * 4 + 3] = 255;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.photoTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      img.width,
      img.height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      rgba,
    );
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  hasPhoto(): boolean {
    return this.photoTex !== null;
  }

  updateSeedPositions(seeds: SeedPos[]): void {
    if (!this.seedTex) return;
    const gl = this.gl;
    const texHeight = Math.max(1, Math.ceil(this.seedCount / 1024));
    const seedData = new Float32Array(1024 * texHeight * 2);
    for (let i = 0; i < seeds.length; i++) {
      seedData[i * 2] = seeds[i].x;
      seedData[i * 2 + 1] = seeds[i].y;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.seedTex);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      1024,
      texHeight,
      gl.RG,
      gl.FLOAT,
      seedData,
    );
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  updateColors(colors: SeedColor[]): void {
    if (!this.colorLookupTex) return;
    const gl = this.gl;
    const texHeight = Math.max(1, Math.ceil(this.seedCount / 1024));
    const colorData = new Float32Array(1024 * texHeight * 4);
    for (let i = 0; i < colors.length; i++) {
      const rgba = colors[i].rgba;
      colorData[i * 4] = rgba[0];
      colorData[i * 4 + 1] = rgba[1];
      colorData[i * 4 + 2] = rgba[2];
      colorData[i * 4 + 3] = rgba[3];
    }
    gl.bindTexture(gl.TEXTURE_2D, this.colorLookupTex);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      1024,
      texHeight,
      gl.RGBA,
      gl.FLOAT,
      colorData,
    );
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  setPreview(width: number, height: number, rgb: Uint8Array): void {
    this.preview = { width, height, data: rgb };
  }

  clearPreview(): void {
    this.preview = null;
  }

  private uploadPreview(): void {
    if (!this.preview) return;
    const gl = this.gl;
    const { width, height, data } = this.preview;
    const rgba = new Uint8Array(this.width * this.height * 4);
    for (let y = 0; y < this.height; y++) {
      const sy = width === this.width && height === this.height ? y : Math.min(height - 1, Math.floor((y * height) / this.height));
      for (let x = 0; x < this.width; x++) {
        const sx = width === this.width && height === this.height ? x : Math.min(width - 1, Math.floor((x * width) / this.width));
        const s = (sy * width + sx) * 3;
        const d = (y * this.width + x) * 4;
        rgba[d] = data[s];
        rgba[d + 1] = data[s + 1];
        rgba[d + 2] = data[s + 2];
        rgba[d + 3] = 255;
      }
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.color.tex);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      this.width,
      this.height,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      rgba,
    );
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  private drawFullscreen(): void {
    const gl = this.gl;
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  runGpu(photoMix = 0): void {
    if (this.seedCount === 0 || !this.seedTex || !this.colorLookupTex) {
      this.presentColor();
      return;
    }
    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.viewport(0, 0, this.width, this.height);

    // 1) Clear A to white.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.idsA.fbo);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // 2) Seed splat into A.
    gl.useProgram(this.splatProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.seedTex);
    gl.uniform1i(gl.getUniformLocation(this.splatProg, "seed_tex"), 0);
    gl.uniform2f(gl.getUniformLocation(this.splatProg, "size"), this.width, this.height);
    gl.drawArrays(gl.POINTS, 0, this.seedCount);

    // 3) JFA passes, ping-pong A<->B.
    const maxDim = Math.max(this.width, this.height);
    let step = 1;
    while (step < maxDim) step <<= 1;
    step >>= 1;
    let flip = false;
    let first = true;
    gl.useProgram(this.jfaProg);
    gl.uniform1i(gl.getUniformLocation(this.jfaProg, "seed_tex"), 0);
    gl.uniform1i(gl.getUniformLocation(this.jfaProg, "src_ids"), 1);
    gl.uniform2i(gl.getUniformLocation(this.jfaProg, "size"), this.width, this.height);
    const stepLoc = gl.getUniformLocation(this.jfaProg, "step");
    while (step >= 1) {
      const dst = !flip ? this.idsB : this.idsA;
      const src = !flip ? this.idsA : this.idsB;
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
      if (first && !flip) {
        gl.clearColor(1, 1, 1, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.seedTex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform1i(stepLoc, step);
      this.drawFullscreen();
      first = false;
      flip = !flip;
      step >>= 1;
    }

    // 4) Shade final ids into color texture.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.color.fbo);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.shadeProg);
    const idsSrc = flip ? this.idsB : this.idsA;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, idsSrc.tex);
    gl.uniform1i(gl.getUniformLocation(this.shadeProg, "ids"), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.colorLookupTex);
    gl.uniform1i(gl.getUniformLocation(this.shadeProg, "color_tex"), 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.photoTex ?? this.colorLookupTex);
    gl.uniform1i(gl.getUniformLocation(this.shadeProg, "photo_tex"), 2);
    gl.uniform1f(gl.getUniformLocation(this.shadeProg, "photo_mix"), photoMix);
    gl.uniform2f(gl.getUniformLocation(this.shadeProg, "size"), this.width, this.height);
    this.drawFullscreen();

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.presentColor();
  }

  private presentColor(): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(this.blitProg);
    const filter = this.width < 512 ? gl.NEAREST : gl.LINEAR;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.color.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.uniform1i(gl.getUniformLocation(this.blitProg, "tex"), 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  present(photoMix = 0): void {
    if (this.preview) {
      this.uploadPreview();
      this.presentColor();
    } else {
      this.runGpu(photoMix);
    }
  }

  presentFinal(): void {
    this.presentColor();
  }

  readColorRgba(): Uint8Array {
    const gl = this.gl;
    const out = new Uint8Array(this.width * this.height * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.color.fbo);
    gl.readPixels(0, 0, this.width, this.height, gl.RGBA, gl.UNSIGNED_BYTE, out);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return out;
  }
}
