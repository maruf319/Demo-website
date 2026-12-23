const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

/* ---------- Skies and mountains ----------
   One WebGL context paints every scene, then copies it into each panel's
   canvas. Without WebGL the panels keep their CSS gradients. */

const NOISE = `
precision highp float;
uniform vec2 uRes; uniform float uT, uSeed;
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for(int i=0;i<6;i++){ s += a*noise(p); p = mat2(1.6,1.2,-1.2,1.6)*p + 7.3; a *= .5; } return s; }
`;

const SKY = NOISE + `
uniform vec3 uTop, uBot, uLit, uShade; uniform float uBase, uScale, uFront;
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 sky = mix(uBot, uTop, smoothstep(0., .72, uv.y));
  vec2 p = vec2(uv.x * uRes.x / uRes.y, uv.y * 1.7) * uScale + uSeed;
  p.x += uT * .025;
  vec2 warp = vec2(fbm(p * .9 + uT * .01), fbm(p * .9 + 4.7)) - .5;
  p += warp * .7;
  float d = fbm(p), l = fbm(p + vec2(.10, .24));
  float th = mix(.30, .80, smoothstep(0., uBase, uv.y));
  float a = smoothstep(th, th + .24, d);
  vec3 cloud = mix(uShade, uLit, clamp(.62 + (d - l) * 2.6, 0., 1.));
  float grain = (hash(gl_FragCoord.xy) - .5) / 160.;
  if (uFront > .5) { gl_FragColor = vec4(cloud * a, a); return; }
  gl_FragColor = vec4(mix(sky, cloud, a) + grain, 1.);
}`;

const RANGE = NOISE + `
uniform vec3 uTop, uHaze, uNear, uGlow; uniform float uPan, uStars;
void main(){
  vec2 uv = gl_FragCoord.xy / uRes; float asp = uRes.x / uRes.y;
  float x = (uv.x - .5) * asp;
  vec3 col = mix(uHaze, uTop, smoothstep(.36, .82, uv.y));
  col = mix(col, uGlow, .75 * exp(-4.5 * length(vec2(x * .8, uv.y - .44))) );
  vec2 cp = vec2(x * 1.3 + uPan * .15 + uT * .012, uv.y * 4.) + 20.;
  float c = smoothstep(.5, .8, fbm(cp)) * smoothstep(.35, .5, uv.y) * (1. - smoothstep(.55, .85, uv.y));
  col = mix(col, mix(uHaze, uGlow, .5), c * .5);
  vec2 sp = gl_FragCoord.xy / uRes.y * 150.; vec2 id = floor(sp);
  float st = step(.985, hash(id)) * smoothstep(.32, .0, length(fract(sp) - .5));
  col += st * uStars * smoothstep(.5, .8, uv.y) * hash(id + 9.);
  for (int i = 0; i < 5; i++) {
    float k = float(i) / 4.;
    float sx = x * mix(1.9, 1.1, k) + uPan * mix(.12, 1., k * k) + float(i) * 13.7 + 3.;
    float n = fbm(vec2(sx, float(i) * 3.1));
    float peak = 1. - abs(2. * noise(vec2(sx * 1.4, 8. + float(i))) - 1.);
    float h = mix(.40, .06, k) + mix(.20, .17, k) * mix(peak * .7 + n * .5, n * 1.3, k);
    h += k * k * .012 * noise(vec2(sx * 90., 1.));
    float e = 1.5 / uRes.y;
    float m = smoothstep(h + e, h - e, uv.y);
    vec3 rock = mix(uHaze, uNear, mix(.22, 1., k));
    rock = mix(rock, uHaze, (1. - k * .8) * smoothstep(0., .22, h - uv.y) * .75);
    col = mix(col, rock, m);
  }
  gl_FragColor = vec4(col + (hash(gl_FragCoord.xy) - .5) / 160., 1.);
}`;

const sky = (top, bot, lit, shade, base, scale, seed, front = 0) => ({
  program: 'sky', res: .75,
  u: { uTop: rgb(top), uBot: rgb(bot), uLit: rgb(lit), uShade: rgb(shade), uBase: base, uScale: scale, uSeed: seed, uFront: front }
});
const SCENES = {
  hero: { ...sky('#1258f5', '#8cc3f3', '#ffffff', '#a9cdf5', .55, 1.7, 3.2), live: true },
  dusk: sky('#40457f', '#c9aecb', '#ffe9e4', '#8f88be', .95, 1.9, 11.4),
  front: sky('#000000', '#000000', '#fff6f3', '#c3b8dc', .5, 1.7, 21.6, 1),
  range: { program: 'range', res: 1.25, live: true, u: { uSeed: 0 } }
};

// Each service has its own time of day.
const HOURS = [
  { uTop: '#555b98', uHaze: '#b7b0d2', uNear: '#36407f', uGlow: '#f5dfe2', uStars: 0, uPan: 0 },
  { uTop: '#1c5fd8', uHaze: '#a6ccf1', uNear: '#1c4691', uGlow: '#eef7ff', uStars: 0, uPan: .55 },
  { uTop: '#57468f', uHaze: '#dba2b4', uNear: '#392d6b', uGlow: '#ffd3ba', uStars: 0, uPan: 1.1 },
  { uTop: '#0f1a45', uHaze: '#4a62a6', uNear: '#0b1433', uGlow: '#a4b8ee', uStars: 1, uPan: 1.65 }
].map(h => ({ ...h, uTop: rgb(h.uTop), uHaze: rgb(h.uHaze), uNear: rgb(h.uNear), uGlow: rgb(h.uGlow) }));
let hour = 0;
const now = structuredClone(HOURS[0]);

function easeHour(k) {
  let moving = false;
  const step = (a, b) => { const d = b - a; if (Math.abs(d) > .0008) moving = true; return a + d * k; };
  for (const key in now) {
    const to = HOURS[hour][key];
    now[key] = Array.isArray(to) ? now[key].map((v, i) => step(v, to[i])) : step(now[key], to);
  }
  return moving;
}

const glCanvas = document.createElement('canvas');
const gl = glCanvas.getContext('webgl', { premultipliedAlpha: true, antialias: false });
const programs = {};
const panels = $$('canvas[data-scene]').map(canvas => ({
  canvas, ctx: canvas.getContext('2d'), scene: SCENES[canvas.dataset.scene], seen: false, stale: true
}));

function compile(frag) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }'], [gl.FRAGMENT_SHADER, frag]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, 'a');
  gl.linkProgram(p);
  const loc = {};
  return { p, at: n => loc[n] ??= gl.getUniformLocation(p, n) };
}

function paint({ canvas, ctx, scene }, t) {
  const w = Math.min(1800, Math.round(canvas.clientWidth * scene.res));
  const h = Math.round(w * canvas.clientHeight / canvas.clientWidth);
  if (!w || !h) return;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  if (glCanvas.width < w || glCanvas.height < h) {
    glCanvas.width = Math.max(glCanvas.width, w); glCanvas.height = Math.max(glCanvas.height, h);
  }
  const prog = programs[scene.program];
  gl.viewport(0, 0, w, h);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(prog.p);
  const u = { ...scene.u, uT: t, ...(scene.program === 'range' ? now : {}) };
  gl.uniform2f(prog.at('uRes'), w, h);
  for (const k in u) Array.isArray(u[k]) ? gl.uniform3fv(prog.at(k), u[k]) : gl.uniform1f(prog.at(k), u[k]);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(glCanvas, 0, glCanvas.height - h, w, h, 0, 0, w, h);
}

let ready = false;
if (gl) {
  try {
    programs.sky = compile(SKY); programs.range = compile(RANGE);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    ready = true;
  } catch (e) { console.warn('Scenes fall back to gradients.', e); }
  glCanvas.addEventListener('webglcontextlost', () => { ready = false; });
}
const watch = new IntersectionObserver(es => es.forEach(e => {
  panels.find(p => p.canvas === e.target).seen = e.isIntersecting;
}), { rootMargin: '200px' });
const resized = new ResizeObserver(es => es.forEach(e => {
  panels.find(p => p.canvas === e.target).stale = true;
}));
panels.forEach(p => { watch.observe(p.canvas); resized.observe(p.canvas); });

/* ---------- Kite ----------
   Flies on a line tied to the hero button and leans toward the pointer. */

const hero = $('.hero'), button = $('.hero .button');
const body = $('.kite-body'), line = $('.kite-string'), tailPath = $('.kite-tail'), bows = $('.kite-bows');
const LINKS = 19;
const tail = Array.from({ length: LINKS }, () => ({ x: 0, y: 0, px: 0, py: 0 }));
const pointer = { x: 0, y: 0 };
const kite = { x: 0, y: 0, vx: 0, vy: 0, a: 20 };
let box, knot, size;
const bowEls = [4, 8, 12, 16].map((at, i) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  el.setAttribute('d', 'M0 0L-11-7V7zM0 0L11-7V7z');
  el.setAttribute('fill', i % 2 ? '#f39a9b' : '#fff');
  bows.append(el);
  return { el, at };
});

function measure() {
  box = hero.getBoundingClientRect();
  const b = button.getBoundingClientRect();
  knot = { x: b.right - box.left - 6, y: b.top - box.top + b.height / 2 };
  size = Math.max(.62, Math.min(1.35, Math.min(box.width, box.height) / 640));
}
function home() {
  const narrow = box.width < 700;
  return { x: box.width * (narrow ? .66 : .855), y: box.height * (narrow ? .21 : .27) };
}
function fly(t) {
  const h = home();
  const tx = h.x + pointer.x * 26 + Math.sin(t * .6) * 16 * size;
  const ty = h.y + pointer.y * 34 + Math.sin(t * .97 + 1) * 12 * size;
  kite.vx = (kite.vx + (tx - kite.x) * .006) * .93;
  kite.vy = (kite.vy + (ty - kite.y) * .006) * .93;
  kite.x += kite.vx; kite.y += kite.vy;
  kite.a += (20 + kite.vx * 7 + Math.sin(t * 1.3) * 3 - kite.a) * .08;

  const r = kite.a * Math.PI / 180, seg = 13 * size;
  tail[0].x = kite.x - Math.sin(r) * 112 * size;
  tail[0].y = kite.y + Math.cos(r) * 112 * size;
  for (let i = 1; i < LINKS; i++) {
    const p = tail[i], vx = (p.x - p.px) * .95, vy = (p.y - p.py) * .95;
    p.px = p.x; p.py = p.y;
    p.x += vx + .055 + Math.sin(t * 2.1 - i * .55) * .075;
    p.y += vy + .10;
  }
  for (let n = 0; n < 5; n++) for (let i = 1; i < LINKS; i++) {
    const a = tail[i - 1], b = tail[i], dx = b.x - a.x, dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1, f = (d - seg) / d;
    if (i === 1) { b.x -= dx * f; b.y -= dy * f; }
    else { a.x += dx * f / 2; a.y += dy * f / 2; b.x -= dx * f / 2; b.y -= dy * f / 2; }
  }
}
function drawKite() {
  body.setAttribute('transform', `translate(${kite.x} ${kite.y}) rotate(${kite.a}) scale(${size})`);
  const cx = knot.x + (kite.x - knot.x) * .94, cy = knot.y + (kite.y - knot.y) * .02;
  // On phones the line swings wide so it never crosses the headline.
  const edge = box.width + 24;
  line.setAttribute('d', box.width < 700
    ? `M${knot.x} ${knot.y}C${edge} ${knot.y - 10} ${edge} ${kite.y + (knot.y - kite.y) * .45} ${kite.x} ${kite.y}`
    : `M${knot.x} ${knot.y}Q${cx} ${cy} ${kite.x} ${kite.y}`);
  let d = `M${tail[0].x} ${tail[0].y}`;
  for (let i = 1; i < LINKS - 1; i++) d += `Q${tail[i].x} ${tail[i].y} ${(tail[i].x + tail[i + 1].x) / 2} ${(tail[i].y + tail[i + 1].y) / 2}`;
  tailPath.setAttribute('d', d);
  for (const { el, at } of bowEls) {
    const a = tail[at - 1], b = tail[at + 1], deg = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI + 90;
    el.setAttribute('transform', `translate(${tail[at].x} ${tail[at].y}) rotate(${deg}) scale(${size})`);
  }
}
function settle() {
  measure();
  Object.assign(kite, home(), { vx: 0, vy: 0 });
  tail.forEach((p, i) => { p.x = p.px = kite.x + i * 3; p.y = p.py = kite.y + 112 * size + i * 11 * size; });
  for (let i = 0; i < 240; i++) fly(i / 60);
  drawKite();
}
settle();
document.fonts?.ready.then(settle);
new ResizeObserver(settle).observe(hero);
if (!still) hero.addEventListener('pointermove', e => {
  const b = hero.getBoundingClientRect();
  pointer.x = (e.clientX - b.left) / b.width * 2 - 1;
  pointer.y = (e.clientY - b.top) / b.height * 2 - 1;
});

/* ---------- Frame loop ---------- */

let last = 0, lag = 0, frame = 0;
function tick(ms) {
  requestAnimationFrame(tick);
  const t = ms / 1000;
  lag = Math.min(lag + t - last, .1);
  const dt = Math.min(t - last, .1);
  last = t; frame++;
  const heroSeen = panels[0].seen;
  if (!still && heroSeen) {
    for (; lag > 1 / 60; lag -= 1 / 60) fly(t);
    drawKite();
  }
  if (!ready) return;
  const turning = easeHour(still ? 1 : 1 - Math.exp(-dt * 3.2));
  for (const p of panels) {
    if (!p.seen) continue;
    const drift = p.scene.live && !still && frame % 2 === 0;
    const turn = turning && p.scene.program === 'range';
    if (p.stale || drift || turn) { paint(p, still ? 0 : t); p.stale = false; }
  }
}
requestAnimationFrame(tick);

/* ---------- Services switch ---------- */

const tabs = $$('.switch [role="tab"]');
function choose(i, focus) {
  hour = i;
  tabs.forEach((tab, n) => {
    const on = n === i;
    tab.setAttribute('aria-selected', on);
    tab.tabIndex = on ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !on;
  });
  if (focus) tabs[i].focus();
}
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => choose(i));
  tab.addEventListener('keydown', e => {
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    choose((to + tabs.length) % tabs.length, true);
  });
});
