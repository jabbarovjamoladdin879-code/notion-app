/** Abri fon: suvda oqqan bo‘yoq va uni sindiradigan shisha panellar bitta shaderda chiziladi. */
export const INKS = [
  { name: "Lojuvard", c: ["#1f3fae", "#2aa7a0", "#12224f"] },
  { name: "Anor", c: ["#b71f45", "#ea8f86", "#4a1030"] },
  { name: "Za’faron", c: ["#e79a1c", "#c4501b", "#5c2a12"] },
  { name: "Feruza", c: ["#0d9488", "#7fd0c3", "#0d4a50"] },
  { name: "Safsar", c: ["#6a3fb5", "#c29be0", "#2a1a5e"] },
  { name: "Siyoh", c: ["#2b3240", "#8d98a8", "#0f141d"] },
];

const MAX = 4;
const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes, uPhase, uPointer, uPush; uniform float uTime, uScale, uDark;
uniform vec3 uInk[3], uGround, uFilm; uniform vec4 uRect[${MAX}]; uniform float uRadius[${MAX}];
out vec4 o;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float v=0.,a=.5; for(int i=0;i<3;i++){ v+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return v; }
vec3 pigment(float i){ i=mod(i,6.); return i<1.?uGround:i<2.?uInk[0]:i<3.?uGround:i<4.?uInk[1]:i<5.?mix(uGround,uInk[1],.35):uInk[2]; }
vec3 marble(vec2 px, float soft){
  vec2 p=px/760.;
  vec2 d=px-uPointer; p-=uPush*exp(-dot(d,d)/42000.);
  vec2 w=vec2(fbm(p+uPhase),fbm(p+uPhase.yx+5.2));
  float f=fbm(p*1.1+2.6*w+uPhase*.35+vec2(uTime*.018,-uTime*.012));
  float v=f*13.+w.x*3., k=fract(v), e=max(fwidth(v)*1.2,soft);
  e=min(e,1.);
  return mix(pigment(floor(v)),pigment(floor(v)+1.),smoothstep(1.-e,1.,k));
}
void main(){
  vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)/uScale, at=px;
  float glass=0.,rim=0.,shade=0.,light=0.;
  for(int i=0;i<${MAX};i++){
    vec4 r=uRect[i]; if(r.z<=0.) continue;
    vec2 h=r.zw*.5, c=px-(r.xy+h); float rad=min(uRadius[i],min(h.x,h.y));
    vec2 q=abs(c)-h+rad; float d=length(max(q,0.))+min(max(q.x,q.y),0.)-rad;
    if(d<0.){
      vec2 n=(q.x>0.&&q.y>0.)?normalize(q):(q.x>q.y?vec2(1,0):vec2(0,1)); n*=sign(c);
      float t=1.-min(-d/26.,1.); // 1 = chekka
      at=px-n*t*t*t*74.;
      glass=1.; rim=t; light=dot(n,normalize(vec2(-.5,-.85)));
    } else shade=max(shade,exp(-d/22.)*.2);
  }
  vec3 col=marble(at,glass*.75);
  if(glass>0.){
    float body=1.-rim*rim*rim;
    col=mix(col,uFilm,.26+.6*body);
    col+=(pow(rim,7.)*(.28+.5*max(light,0.))+pow(rim,3.)*.12*max(-light,0.))*mix(1.,.45,uDark);
  } else col*=1.-shade;
  o=vec4(col,1);
}`;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const phaseOf = (id: string) => {
  let h = 2166136261;
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return [((h >>> 0) % 997) / 160, ((h >>> 12) % 991) / 160];
};
const target = { phase: phaseOf("varaq"), ink: INKS[0].c.flatMap(rgb), live: true };

/** Naqshni sahifaga moslaydi: o‘tishda bo‘yoq eski naqshdan yangisiga oqib o‘tadi. */
export function setMarble(id: string, ink: number, live = false) {
  Object.assign(target, { phase: phaseOf(id), ink: INKS[ink].c.flatMap(rgb), live });
}

export function startMarble(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "low-power" });
  if (!gl) return document.documentElement.classList.add("no-gl");
  let u: (name: string) => WebGLUniformLocation | null;

  function setup() {
    const prog = gl!.createProgram();
    for (const [type, src] of [
      [gl!.VERTEX_SHADER, "#version 300 es\nvoid main(){ gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0,1); }"],
      [gl!.FRAGMENT_SHADER, FRAG],
    ] as const) {
      const s = gl!.createShader(type)!;
      gl!.shaderSource(s, src); gl!.compileShader(s); gl!.attachShader(prog, s);
    }
    gl!.linkProgram(prog);
    if (!gl!.getProgramParameter(prog, gl!.LINK_STATUS)) return false;
    gl!.useProgram(prog);
    const cache = new Map<string, WebGLUniformLocation | null>();
    u = (n) => cache.has(n) ? cache.get(n)! : (cache.set(n, gl!.getUniformLocation(prog, n)), cache.get(n)!);
    return true;
  }
  if (!setup()) return document.documentElement.classList.add("no-gl");

  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const now = { phase: [...target.phase], ink: [...target.ink] };
  const pointer = [0, 0], push = [0, 0];
  let quality = 1, slow = 0, flow = 0, before = 0, signature = "";
  canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
  canvas.addEventListener("webglcontextrestored", () => { setup(); signature = ""; });
  addEventListener("pointermove", (e) => {
    if (!target.live || still.matches) return;
    push[0] = Math.max(-0.22, Math.min(0.22, push[0] + e.movementX / 1400));
    push[1] = Math.max(-0.22, Math.min(0.22, push[1] + e.movementY / 1400));
    pointer[0] = e.clientX; pointer[1] = e.clientY;
  }, { passive: true });

  requestAnimationFrame(function frame(t) {
    requestAnimationFrame(frame);
    const dt = t - before;
    if (dt < 30) return; // ~30 fps yetarli
    before = t;
    const ease = still.matches ? 1 : 1 - Math.exp(-Math.min(dt, 60) / 260);
    let moving = false;
    for (const key of ["phase", "ink"] as const) now[key].forEach((v, i) => {
      const gap = target[key][i] - v;
      if (Math.abs(gap) > 0.0008) { now[key][i] = v + gap * ease; moving = true; } else now[key][i] = target[key][i];
    });
    push[0] *= 0.95; push[1] *= 0.95;
    const live = target.live && !still.matches;
    const dark = document.documentElement.dataset.theme === "dark";
    const rects = [...document.querySelectorAll("[data-glass]")].slice(0, MAX).map((el) => {
      const r = el.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height, parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0];
    });
    const next = JSON.stringify([rects, innerWidth, innerHeight, dark, quality]);
    if (!live && !moving && next === signature) return;
    signature = next;
    // Sekin GPU: kadrlar cho‘zilsa aniqlik pasayadi
    if (live || moving) { slow = dt > 55 && dt < 500 ? slow + 1 : 0; if (slow > 8 && quality > 0.4) { quality -= 0.2; slow = 0; } }
    if (live) flow += Math.min(dt, 60) / 1000;

    const w = Math.round(innerWidth * quality), h = Math.round(innerHeight * quality);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    gl.uniform2f(u("uRes"), w, h);
    gl.uniform1f(u("uScale"), quality);
    gl.uniform1f(u("uTime"), flow);
    gl.uniform1f(u("uDark"), dark ? 1 : 0);
    gl.uniform2fv(u("uPhase"), now.phase);
    gl.uniform2fv(u("uPointer"), pointer);
    gl.uniform2fv(u("uPush"), push);
    gl.uniform3fv(u("uInk"), now.ink);
    gl.uniform3fv(u("uGround"), rgb(dark ? "#0c1424" : "#e3ebea"));
    gl.uniform3fv(u("uFilm"), rgb(dark ? "#111b2e" : "#f4f8f8"));
    const flat = new Float32Array(MAX * 4), radius = new Float32Array(MAX);
    rects.forEach((r, i) => { flat.set(r.slice(0, 4), i * 4); radius[i] = r[4]; });
    gl.uniform4fv(u("uRect"), flat);
    gl.uniform1fv(u("uRadius"), radius);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  });
}
