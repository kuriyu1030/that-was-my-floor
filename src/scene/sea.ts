// 海。古い海図のように、島のまわりを何本もの水線がとりまく。別の島との境には、濃い海の筋が通る。
import { program } from './gl.ts';
import type { GL, Prog } from './gl.ts';

const QUAD = `
layout(location=0) in vec2 a_p; out vec2 v_n;
void main(){ v_n=a_p; gl_Position=vec4(a_p,0.,1.); }`;

/** 岸までの距離を小さな画像に描いておく。赤はいちばん近い島まで、緑は次に近い島がどれだけ遠いか */
const DF = `
in vec2 v_n; out vec4 o;
uniform vec4 u_rect; uniform int u_n; uniform vec4 u_c[64]; uniform vec2 u_h[64];
void main(){
  vec2 w=u_rect.xy+(v_n*.5+.5)*u_rect.zw; float d=400.,one=400.,two=400.,isle=0.;
  for(int i=0;i<=u_n;i++){
    // 箱は島の順に並んでいる。島が替わったら、そこまでを1つの岸として比べる
    if(i==u_n||u_c[i].w!=isle){ two=min(two,max(one,d)); one=min(one,d); d=400.; if(i==u_n) break; isle=u_c[i].w; }
    vec4 c=u_c[i]; vec2 q=abs(w-c.xy)-u_h[i];
    float b=length(max(q,0.))+min(max(q.x,q.y),0.)-3.+(1.-c.z)*70.;
    float h=max(10.-abs(d-b),0.)/10.; d=min(d,b)-h*h*2.; }
  o=vec4(clamp((one+24.)/280.,0.,1.),clamp((two-one)/64.,0.,1.),0.,1.);
}`;

const NOISE = `
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }`;

const SEA = `
in vec2 v_n; out vec4 o;
uniform vec4 u_view; // 中心x,y と 半分の幅・高さ（世界）
uniform vec4 u_rect; uniform sampler2D u_df; uniform float u_t, u_px, u_rough;
uniform vec3 u_deep, u_mid, u_lite, u_foam; uniform vec4 u_rip[8];
${NOISE}
vec2 df(vec2 w){ vec2 q=(w-u_rect.xy)/u_rect.zw; vec2 c=clamp(q,0.,1.); vec2 x=texture(u_df,c).rg;
  return vec2(x.r*280.-24.+length((q-c)*u_rect.zw),x.g*64.); }
float dots(vec2 w,float cell){ vec2 r=vec2(w.x+w.y,w.y-w.x)*.7071/cell*6.2832; return (cos(r.x)+cos(r.y))*.25+.5; }
void main(){
  vec2 w=u_view.xy+vec2(v_n.x,-v_n.y)*u_view.zw; float t=u_t;
  vec2 wob=vec2(vn(w*.02+vec2(t*.10,3.)),vn(w*.02+vec2(9.,-t*.08)))-.5;
  float lap=sin(t*.9+w.x*.012)*2.2;
  vec2 far=df(w+wob*(9.+u_rough*14.)); float d=far.x+lap;
  // 別の島との境。浅瀬も水線も、ここで切れる
  float cut=smoothstep(20.,6.,far.y)*smoothstep(88.,44.,d);
  float swell=vn(vec2(w.x*.0042+t*.035,w.y*.0085-t*.02))*.62+vn(vec2(w.x*.011-t*.05,w.y*.02+t*.03))*.38;
  float s=dots(w,6.4), e=.09*clamp(u_px*1.6,.6,3.);
  float near=smoothstep(230.,20.,d);
  float a=near*.95+swell*.72-.5-cut*.42;
  vec3 c=mix(u_deep,u_mid,smoothstep(-e,e,a-(s-.5)*.55));
  float b=smoothstep(78.,2.,d)*1.05+(swell-.5)*.5-.38-cut*1.2;
  c=mix(c,u_lite,smoothstep(-e,e,b-(s-.5)*.5)*.92);
  // 箱が落とす影
  float sh=df(w-vec2(9.,13.)).x; c=mix(c,u_deep*.72,smoothstep(1.2,-1.2,sh-2.)*.62);
  // 水線
  float foam=0.;
  for(int i=0;i<5;i++){ float f=float(i); float r=7.+f*(12.5+f*2.7)+sin(t*.8-f*.9)*1.8;
    float wd=2.05-f*.27; float br=vn(w*.017+f*7.3+t*.03);
    float l=smoothstep(wd+u_px*1.1,wd-u_px*.4,abs(d-r))*smoothstep(.16+f*.075,.30+f*.075,br);
    foam=max(foam,l*(1.-f*.17)); }
  foam*=1.-cut;
  // 沖の波がしら
  vec2 g=vec2(118.,64.); vec2 id=floor(w/g); 
  for(int k=0;k<2;k++){ vec2 cid=id+vec2(float(k),0.)-vec2(.0); float h=hash(cid+3.7); if(h<.44) continue;
    vec2 ctr=(cid+vec2(.2+.5*hash(cid),.25+.5*hash(cid+9.)))*g; float life=fract(t*(.07+.05*hash(cid+5.))+h);
    vec2 q=w-ctr-vec2(life*22.-11.,0.); float env=smoothstep(0.,.25,life)*smoothstep(1.,.7,life); float len=17.+13.*hash(cid+2.);
    float yy=q.y+abs(sin(q.x*.155))*-5.+2.; float m=smoothstep(len,len-5.,abs(q.x));
    foam=max(foam,smoothstep(1.5+u_px,1.5-u_px*.4,abs(yy))*m*env*smoothstep(95.,150.,d)*.85); }
  // 波紋
  for(int i=0;i<8;i++){ vec4 r=u_rip[i]; if(r.w<=0.) continue; vec2 q=(w-r.xy)*vec2(1.,1.18); float l=length(q);
    for(int j=0;j<2;j++){ float rr=r.z*(64.-float(j)*24.); foam=max(foam,smoothstep(2.6*r.w+u_px,2.6*r.w-u_px,abs(l-rr))*r.w*step(1.,d)); } }
  if(u_rough>.01){ float z=vn(vec2(w.x*.014+w.y*.006+t*1.1,w.y*.115-t*.7))*.7+vn(vec2(w.x*.05-t,w.y*.21))*.3; foam=max(foam,smoothstep(.745,.79,z)*u_rough*.5*step(6.,d)); }
  c=mix(c,u_foam,foam);
  o=vec4(c,1.);
}`;

const AIR = `
in vec2 v_n; out vec4 o;
uniform vec4 u_view; uniform vec2 u_res; uniform float u_t,u_rain,u_fog,u_flash,u_dark;
${NOISE}
void main(){
  vec2 px=gl_FragCoord.xy; vec2 w=u_view.xy+vec2(v_n.x,-v_n.y)*u_view.zw;
  vec4 c=vec4(0.);
  if(u_fog>.01){ float f=0.; 
    for(int i=0;i<3;i++){ float k=float(i); float y=w.y*(.012+k*.004)+k*3.1; float row=floor(y); 
      float x=w.x*.0042+u_t*(.05+.03*k)*(mod(row,2.)<1.?1.:-1.)+hash(vec2(row,k))*9.; float band=smoothstep(.1,.2,fract(y))*smoothstep(.9,.8,fract(y));
      f=max(f,smoothstep(.46,.50,vn(vec2(x,row*3.+k)))*band*(.5+.2*k)); }
    c=mix(c,vec4(.93,.91,.83,1.),f*u_fog); }
  if(u_rain>.01){ float r=0.;
    for(int i=0;i<3;i++){ float k=float(i); vec2 q=px/u_res.y*(22.+k*13.); q.x+=q.y*.32; q.y*=.17; q.y+=u_t*(4.6+k*1.3); vec2 id=floor(q);
      float h=hash(id+k*17.); vec2 f=fract(q); r=max(r,step(h,.34*u_rain)*smoothstep(.09,.03,abs(f.x-.5))*smoothstep(0.,.35,f.y)*smoothstep(1.,.65,f.y)*(.62-k*.13)); }
    c=mix(c,vec4(.90,.94,.93,1.),r); }
  float n=hash(floor(px)+fract(u_t)*0.); float pap=vn(px*.35)*.6+vn(px*.021)*.4;
  float g=(.5-pap)*.09+(n-.5)*.045; vec4 gr=g>0.?vec4(vec3(1.,.97,.88)*g,g):vec4(vec3(.05,.08,.1)*-g,-g);
  c=gr+c*(1.-gr.a);
  vec2 v=v_n; float vig=smoothstep(.75,1.75,dot(v,v))*(.18+u_dark*.25); c=vec4(vec3(.05,.1,.14)*vig,vig)+c*(1.-vig);
  c=mix(c,vec4(1.,.99,.93,1.),u_flash);
  o=c;
}`;

export interface Palette { deep: number[]; mid: number[]; lite: number[]; foam: number[]; light: number[] }
const rgb = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const pal = (deep: string, mid: string, lite: string, foam: string, light: string): Palette =>
  ({ deep: rgb(deep), mid: rgb(mid), lite: rgb(lite), foam: rgb(foam), light: rgb(light) });

export type Hour = 'dawn' | 'am' | 'pm' | 'dusk' | 'night' | 'storm';
export const HOURS: Record<Hour, Palette> = {
  dawn: pal('#4c8f96', '#8cbcb0', '#e9d7a8', '#fbf6e6', '#fff3e2'),
  am: pal('#2b8a88', '#4aa6a0', '#9fd0c1', '#fbf6e6', '#ffffff'),
  pm: pal('#2f8480', '#62a990', '#d8cf98', '#fdf6de', '#fff4dc'),
  dusk: pal('#7b4a5b', '#cf7a56', '#f2b26b', '#fff0cf', '#ffd9b4'),
  night: pal('#13263a', '#1f4258', '#3a6c7c', '#cfe0dc', '#8ea6cc'),
  storm: pal('#101d2a', '#1c3444', '#33566a', '#dfe8e4', '#8097b4'),
};

/** 岸になる箱。w と h は半分の大きさ、isle は島の番号（番号の順に並べて渡す） */
export interface Shore { x: number; y: number; w: number; h: number; p: number; isle: number }

export class Sea {
  private gl: GL;
  private df: Prog;
  private sea: Prog;
  private air: Prog;
  private vao: WebGLVertexArrayObject;
  private tex: WebGLTexture;
  private fbo: WebGLFramebuffer;
  private rect: [number, number, number, number] = [-500, -500, 1000, 1000];
  private stamp = '';
  readonly rip = new Float32Array(32);
  private static SIZE = 512;

  constructor(gl: GL) {
    this.gl = gl;
    this.df = program(gl, QUAD, DF);
    this.sea = program(gl, QUAD, SEA);
    this.air = program(gl, QUAD, AIR);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, Sea.SIZE, Sea.SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** 岸の形が変わったときだけ、距離の画像を作り直す */
  shore(list: Shore[]): void {
    const { gl, df } = this;
    const c = new Float32Array(256);
    const half = new Float32Array(128);
    const near = (v: number): number => Math.round(v * 4) / 4;
    let x0 = 1e9;
    let y0 = 1e9;
    let x1 = -1e9;
    let y1 = -1e9;
    const n = Math.min(64, list.length);
    for (let i = 0; i < n; i++) {
      const s = list[i]!;
      c.set([near(s.x), near(s.y), Math.round(s.p * 100) / 100, s.isle], i * 4);
      half.set([near(s.w), near(s.h)], i * 2);
      x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x);
      y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y);
    }
    const stamp = `${c.subarray(0, n * 4).join()}/${half.subarray(0, n * 2).join()}`;
    if (stamp === this.stamp) return;
    this.stamp = stamp;
    const m = 330;
    this.rect = [x0 - m, y0 - m, x1 - x0 + m * 2, y1 - y0 + m * 2];
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, Sea.SIZE, Sea.SIZE);
    gl.disable(gl.BLEND);
    gl.useProgram(df.p);
    gl.uniform4f(df.u('u_rect'), ...this.rect);
    gl.uniform1i(df.u('u_n'), n);
    gl.uniform4fv(df.u('u_c'), c);
    gl.uniform2fv(df.u('u_h'), half);
    this.draw();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private draw(): void {
    this.gl.bindVertexArray(this.vao);
    this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4);
    this.gl.bindVertexArray(null);
  }

  paint(view: readonly [number, number, number, number], t: number, px: number, rough: number, p: Palette): void {
    const { gl, sea } = this;
    gl.disable(gl.BLEND);
    gl.useProgram(sea.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(sea.u('u_df'), 0);
    gl.uniform4f(sea.u('u_view'), ...view);
    gl.uniform4f(sea.u('u_rect'), ...this.rect);
    gl.uniform1f(sea.u('u_t'), t);
    gl.uniform1f(sea.u('u_px'), px);
    gl.uniform1f(sea.u('u_rough'), rough);
    gl.uniform3fv(sea.u('u_deep'), p.deep);
    gl.uniform3fv(sea.u('u_mid'), p.mid);
    gl.uniform3fv(sea.u('u_lite'), p.lite);
    gl.uniform3fv(sea.u('u_foam'), p.foam);
    gl.uniform4fv(sea.u('u_rip'), this.rip);
    this.draw();
  }

  /** 雨・霧・稲光・紙のざらつき */
  veil(view: readonly [number, number, number, number], w: number, h: number, t: number, rain: number, fog: number, flash: number, dark: number): void {
    const { gl, air } = this;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(air.p);
    gl.uniform4f(air.u('u_view'), ...view);
    gl.uniform2f(air.u('u_res'), w, h);
    gl.uniform1f(air.u('u_t'), t);
    gl.uniform1f(air.u('u_rain'), rain);
    gl.uniform1f(air.u('u_fog'), fog);
    gl.uniform1f(air.u('u_flash'), flash);
    gl.uniform1f(air.u('u_dark'), dark);
    this.draw();
  }
}
