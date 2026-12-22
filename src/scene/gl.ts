// WebGL2 の下まわり

export interface Prog { p: WebGLProgram; u: (name: string) => WebGLUniformLocation | null }
export interface Tex { t: WebGLTexture; w: number; h: number }
export type GL = WebGL2RenderingContext;

export function program(gl: GL, vs: string, fs: string): Prog {
  const make = (type: number, src: string): WebGLShader => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, `#version 300 es\nprecision highp float;\n${src}`);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(p, make(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, make(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
  const seen = new Map<string, WebGLUniformLocation | null>();
  return {
    p,
    u: (n) => {
      if (!seen.has(n)) seen.set(n, gl.getUniformLocation(p, n));
      return seen.get(n)!;
    },
  };
}

export async function picture(url: string): Promise<HTMLImageElement> {
  const im = new Image();
  im.decoding = 'async';
  im.src = url;
  await im.decode();
  return im;
}

export function texture(gl: GL, im: HTMLImageElement): Tex {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return { t, w: im.naturalWidth, h: im.naturalHeight };
}

const VS = `
layout(location=0) in vec2 a_p; layout(location=1) in vec2 a_uv; layout(location=2) in vec4 a_c; layout(location=3) in vec2 a_x;
uniform vec4 u_cam; // 中心x,y と 拡大x,y
out vec2 v_uv; out vec4 v_c; flat out vec2 v_x;
void main(){ v_uv=a_uv; v_c=a_c; v_x=a_x; vec2 q=(a_p-u_cam.xy)*u_cam.zw; gl_Position=vec4(q.x,-q.y,0.,1.); }`;
const FS = `
in vec2 v_uv; in vec4 v_c; flat in vec2 v_x; out vec4 o;
uniform sampler2D u_t0,u_t1,u_t2,u_t3; uniform vec3 u_light;
void main(){
  vec4 c = v_x.x<.5 ? texture(u_t0,v_uv,-.5) : v_x.x<1.5 ? texture(u_t1,v_uv,-.5) : v_x.x<2.5 ? texture(u_t2,v_uv,-.5) : texture(u_t3,v_uv,-.5);
  vec3 rgb = c.rgb*v_c.rgb*mix(u_light,vec3(1.),v_x.y);
  o = vec4(rgb,c.a)*v_c.a;
}`;
const F = 10;
const MAX = 900;

/** 絵をまとめて描く */
export class Batch {
  private data = new Float32Array(MAX * 4 * F);
  private n = 0;
  private buf: WebGLBuffer;
  private vao: WebGLVertexArrayObject;
  private prog: Prog;
  private gl: GL;
  constructor(gl: GL) {
    this.gl = gl;
    this.prog = program(gl, VS, FS);
    this.buf = gl.createBuffer();
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    let off = 0;
    [2, 2, 4, 2].forEach((size, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, F * 4, off);
      off += size * 4;
    });
    const idx = new Uint16Array(MAX * 6);
    for (let i = 0; i < MAX; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }
  /** p は左上から時計回りの4点 */
  quad(p: ArrayLike<number>, u0: number, v0: number, u1: number, v1: number, r: number, g: number, b: number, a: number, tex: number, lit: number): void {
    if (this.n >= MAX) return;
    const d = this.data;
    let o = this.n++ * 4 * F;
    for (let i = 0; i < 4; i++) {
      d[o] = p[i * 2]!; d[o + 1] = p[i * 2 + 1]!;
      d[o + 2] = i === 0 || i === 3 ? u0 : u1; d[o + 3] = i < 2 ? v0 : v1;
      d[o + 4] = r; d[o + 5] = g; d[o + 6] = b; d[o + 7] = a;
      d[o + 8] = tex; d[o + 9] = lit;
      o += F;
    }
  }
  flush(cam: readonly [number, number, number, number], light: readonly [number, number, number], tex: (Tex | null)[]): void {
    if (!this.n) return;
    const { gl, prog } = this;
    gl.useProgram(prog.p);
    gl.uniform4f(prog.u('u_cam'), ...cam);
    gl.uniform3f(prog.u('u_light'), ...light);
    tex.forEach((t, i) => {
      if (!t) return;
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t.t);
      gl.uniform1i(prog.u(`u_t${i}`), i);
    });
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.n * 4 * F);
    gl.drawElements(gl.TRIANGLES, this.n * 6, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
    this.n = 0;
  }
}
