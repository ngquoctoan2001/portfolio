import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { gsap } from 'gsap';
import Lenis from 'lenis';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as CANNON from 'cannon-es';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const answer = $('#answer'), loadNote = $('#load');

/* ---------- things that work without WebGL ---------- */
let audio;
const TONES = { 1: [697, 1209], 2: [697, 1336], 3: [697, 1477], 4: [770, 1209], 5: [770, 1336], 6: [770, 1477], 7: [852, 1209], 8: [852, 1336], 9: [852, 1477], star: [941, 1209], 0: [941, 1336], hash: [941, 1477] };
function tone(key) {
  try {
    audio ??= new AudioContext(); const t = audio.currentTime, g = audio.createGain(); g.connect(audio.destination);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.06, t + .01); g.gain.setValueAtTime(.06, t + .15); g.gain.linearRampToValueAtTime(0, t + .19);
    for (const f of TONES[key]) { const o = audio.createOscillator(); o.frequency.value = f; o.connect(g); o.start(t); o.stop(t + .2); }
  } catch { /* sound is optional */ }
}
const REPLY = { 1: 'Order confirmed. The sales platform keeps the stock on hold until dispatch.', 0: 'Order cancelled. The sales platform gets the result and updates the order.' };
let onKey = () => {};
function press(key) {
  const text = REPLY[key] ?? 'That key isn’t an option. Press 1 to confirm or 0 to cancel.';
  answer.textContent = text; tone(key); onKey(key);
}
$$('[data-key]').forEach(b => b.addEventListener('click', () => press(b.dataset.key)));
$('#copy').addEventListener('click', async e => {
  const b = e.currentTarget;
  try { await navigator.clipboard.writeText('ngquoctoan2001@gmail.com'); b.lastChild.textContent = 'Copied'; } catch { b.lastChild.textContent = 'Select the address above'; }
  setTimeout(() => { b.lastChild.textContent = 'Copy email'; }, 2400);
});

/* ---------- scene: 1 screen height is always VIEW world units, so 3D sits exactly on the page layout ---------- */
const DIST = 17, FOV = 24, VIEW = 2 * DIST * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const canvas = $('#gl');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' }); }
catch { loadNote.textContent = '3D needs WebGL, which is off in this browser. Everything else on the page works.'; }
if (renderer) start().catch(e => { console.error(e); document.documentElement.classList.remove('gl'); loadNote.textContent = 'The 3D models did not load. Everything else on the page works.'; });

async function start() {
  const gltf = await new GLTFLoader().loadAsync('models/portfolio.glb', e => { loadNote.textContent = `Loading 3D models, ${(e.loaded / 1048576).toFixed(1)} MB`; });
  const parts = {}; gltf.scene.traverse(o => { parts[o.name] ??= o; }); const part = n => parts[n];

  renderer.toneMapping = THREE.NeutralToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(FOV, 1, 1, 60);

  { // bright photo studio baked into the environment that the enamel and glass reflect
    const st = new THREE.Scene(); st.background = new THREE.Color('#5b5e70');
    const panel = (w, h, x, y, z, c, p) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(p), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); st.add(m); };
    panel(8, 5, -3, 9, 3, '#ffffff', 3); panel(3, 1.6, 4.5, 9, -3, '#ffffff', 6); panel(1.2, 12, -9, 2, 4, '#ffffff', 8); panel(.8, 12, 9, 0, 5, '#ffffff', 7); panel(12, 3, 0, -8, 5, '#d9cfff', .9);
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(st, .012).texture; scene.environmentIntensity = .85; pm.dispose();
  }
  const key = new THREE.DirectionalLight('#ffffff', 2.9); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 4; key.shadow.bias = -.0005; key.shadow.normalBias = .012;
  Object.assign(key.shadow.camera, { left: -7.5, right: 7.5, top: 5.5, bottom: -5.5, near: 1, far: 30 }); scene.add(key, key.target);

  /* backdrop: one colour band per section, painted at the section's place on the page */
  const BANDS = $$('[data-a]').map(el => ({ el, light: el.dataset.a === 'light', a: new THREE.Color(el.dataset.a === 'light' ? '#f6f4ff' : el.dataset.a), b: new THREE.Color(el.dataset.b ?? '#f6f4ff') })), NB = BANDS.length;
  const bu = { res: { value: new THREE.Vector2() }, top: { value: 0 }, time: { value: 0 }, at: { value: new THREE.Vector2() }, rad: { value: 48 }, e: { value: BANDS.map(() => 0) }, li: { value: BANDS.map(b => +b.light) }, ca: { value: BANDS.map(b => b.a) }, cb: { value: BANDS.map(b => b.b) } };
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: bu, vertexShader: 'varying vec2 p;void main(){p=position.xy*.5+.5;gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader: `varying vec2 p;uniform vec2 res,at;uniform float top,time,rad;uniform float e[${NB}],li[${NB}];uniform vec3 ca[${NB}],cb[${NB}];
      vec3 blob(vec3 c,vec3 k,vec2 o,float s,vec2 q){vec2 d=q-o;return mix(c,k,.62*exp(-dot(d,d)*s));}
      void main(){float asp=res.x/res.y;vec2 px=vec2(p.x*res.x,(1.-p.y)*res.y),q=vec2(p.x*asp,p.y);float y=px.y+top;
        vec3 mesh=vec3(.922,.905,1.);
        mesh=blob(mesh,vec3(.60,.42,1.),vec2(asp*.78+.12*sin(time*.21),.72+.1*cos(time*.17)),2.6,q);
        mesh=blob(mesh,vec3(1.,.40,.60),vec2(asp*.95+.1*cos(time*.19),.18+.1*sin(time*.23)),3.4,q);
        mesh=blob(mesh,vec3(.28,.74,1.),vec2(asp*.48+.14*sin(time*.15+2.),.05+.08*cos(time*.2)),3.6,q);
        mesh=blob(mesh,vec3(1.,.72,.30),vec2(asp*.45+.12*cos(time*.18+1.),1.02),4.2,q);
        vec3 c=mesh;float glow=exp(-dot((p-at)*vec2(asp,1.),(p-at)*vec2(asp,1.))*4.);
        for(int i=0;i<${NB};i++){float dx=max(max(rad-px.x,px.x-res.x+rad),0.),edge=e[i]+(i==0?0.:rad-sqrt(max(rad*rad-dx*dx,0.)));
          vec3 k=mix(ca[i],cb[i],clamp((px.x/res.x+(y-e[i])/res.y)*.42,0.,1.));k=mix(k,min(k*1.55+.02,vec3(.95)),glow*.55);k=mix(k,mix(vec3(.922,.905,1.),mesh,.55),li[i]);if(i==0)k=mesh;
          c=mix(c,k,smoothstep(-.7,.7,y-edge));}
        float pk=max(c.r,max(c.g,c.b));if(pk>.76)c*=(.0576/(1.-min(pk,.93))+.52)/pk;float m=min(c.r,min(c.g,c.b));c+=m<.04?.4*sqrt(m)-m:.04;   // inverse of the neutral tone curve, so page colours stay exact
        gl_FragColor=vec4(c,1.);}` }));
  bg.frustumCulled = false; bg.renderOrder = -10; scene.add(bg);

  /* materials: glossy enamel in each module's own colour, white internals */
  const HUE = ['#12b76a', '#0aa3b8', '#ff7414', '#7442ff', '#1670f5', '#ffbf0f', '#f02a88', '#ff4524', '#7cc51c'], P = o => new THREE.MeshPhysicalMaterial(o), gloss = { roughness: .38, clearcoat: .55, clearcoatRoughness: .08 };
  const glass = P({ color: '#ffffff', roughness: .015, transmission: 1, thickness: .07, ior: 1.5, dispersion: 6, envMapIntensity: .7 }), white = P({ color: '#f3f1f8', ...gloss }), metal = P({ color: '#d5d7de', metalness: 1, roughness: .24 }), ink = P({ color: '#120f22', roughness: .42 });
  const lens = P({ color: '#0a1020', roughness: 0, transparent: true, opacity: .16, iridescence: 1, iridescenceIOR: 2.1, iridescenceThicknessMinimum: 260, iridescenceThicknessMaximum: 260, envMapIntensity: 4, depthWrite: false }), coat = P({ color: '#35208a', metalness: 1, roughness: .05, iridescence: 1, iridescenceIOR: 2.2, iridescenceThicknessMinimum: 380, iridescenceThicknessMaximum: 380 });
  HUE.forEach((h, i) => { const c = new THREE.Color(h), deep = c.clone().multiplyScalar(.28), look = { titan: metal, bright: white, pale: white, glass, lens, coat, ink, black: i === 6 ? P({ color: '#17131f', roughness: .4, clearcoat: .4 }) : P({ color: deep, ...gloss }), ceramic: P({ color: deep, ...gloss }), accent: P({ color: i === 5 ? '#ff4524' : '#ffd02b', ...gloss }), mirror: P({ color: '#a98bff', metalness: 1, roughness: .05 }) }, shell = P({ color: c, ...gloss });
    part('m' + (i + 1)).traverse(o => { if (!o.isMesh) return; const n = o.material.name; o.material = n === 'titan' && o.parent.name.endsWith('_tray') ? shell : look[n]; const clear = n === 'glass' || n === 'lens'; o.castShadow = o.receiveShadow = !clear; }); });

  const device = new THREE.Group(), turn = new THREE.Group(); device.add(turn); scene.add(device);
  const sc2 = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }), sx = sc2.getContext('2d'); sx.fillStyle = '#000'; sx.fillRect(0, 0, 256, 256); sx.filter = 'blur(20px)'; sx.fillStyle = '#fff'; sx.beginPath(); sx.roundRect(56, 56, 144, 144, 26); sx.fill();
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.75), new THREE.MeshBasicMaterial({ color: '#1a0f3d', alphaMap: new THREE.CanvasTexture(sc2), transparent: true, depthWrite: false })); shade.renderOrder = -5; turn.add(shade);   // soft shadow under the device
  const mods = [...Array(9)].map((_, i) => { const g = part('m' + (i + 1)), home = g.position.clone(); turn.add(g); return { g, home, inner: part(`m${i + 1}_inner`), cap: part(`m${i + 1}_cap`), lift: 0, drop: calm ? 1 : 0, hop: 0, ring: 0 }; });
  const bins = [...Array(36)].map((_, i) => part('bin_' + i)), focus = part('focus'), dial = part('dial'), binZ = bins[0].position.z;
  const keys = Object.keys(TONES).map(k => { const o = part('key_' + k); o.userData.key = k; return o; }), keyZ = keys[0].position.z;
  onKey = k => { const o = keys.find(x => x.userData.key === k); gsap.killTweensOf(o.position); gsap.timeline().to(o.position, { z: keyZ - .045, duration: .07 }).to(o.position, { z: keyZ, duration: .35, ease: 'back.out(3)' }); };

  /* orders travelling between modules, shown while the device is apart */
  const flow = { time: { value: 0 }, a: { value: 0 } }, flowMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: flow, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec2 u;uniform float time,a;void main(){float q=fract(u.x-time*.35);float g=exp(-pow((q-.5)*16.,2.));gl_FragColor=vec4(mix(vec3(.12,.08,.35),vec3(1.4,.12,.05),g),a*(.3+.7*g)*smoothstep(0.,.06,u.x)*smoothstep(1.,.94,u.x));}' });
  const GAP = 1.34, spot = i => new THREE.Vector3((i % 3 - 1) * GAP, (1 - Math.floor(i / 3)) * GAP, 0);
  const ROUTE = {}; for (const [a, b] of [[2, 7], [7, 2], [2, 0]]) { const A = spot(a).setZ(1.35), B = spot(b).setZ(1.35), m = A.clone().lerp(B, .5).setZ(2.5); if (b === 2) { A.x -= .16; B.x -= .16; m.x -= .7; } const curve = ROUTE[a + '-' + b] = new THREE.QuadraticBezierCurve3(A, m, B); turn.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 60, .011, 8), flowMat)); }

  /* ---------- one order travelling through the platform ---------- */
  const parcel = new THREE.Mesh(new RoundedBoxGeometry(.3, .3, .3, 4, .05), P({ color: '#ffd02b', ...gloss })), band = new THREE.Mesh(new RoundedBoxGeometry(.31, .08, .31, 2, .02), P({ color: '#ff4524', ...gloss })); parcel.add(band); parcel.castShadow = true; parcel.scale.setScalar(.001); turn.add(parcel);
  const bits = new THREE.InstancedMesh(new THREE.BoxGeometry(.09, .09, .02), new THREE.MeshStandardMaterial({ roughness: .5 }), 160), bit = [...Array(160)].map(() => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), life: 0 })), dummy = new THREE.Object3D(); bits.frustumCulled = false; bits.visible = false; scene.add(bits);
  bit.forEach((_, i) => bits.setColorAt(i, new THREE.Color(HUE[i % 9])));
  function burst() { bits.visible = true; const o = mods[0].g.getWorldPosition(new THREE.Vector3()); bit.forEach(b => { const a = Math.random() * 6.28, s = 1 + Math.random() * 3.4; b.p.copy(o); b.v.set(Math.cos(a) * s, 3 + Math.random() * 5, Math.sin(a) * s); b.r.set(Math.random() * 6, Math.random() * 6, 0); b.life = 1.6 + Math.random(); }); }
  const steps = $$('#order li'), run = $('#run'), STEP = ['#e8630c', '#d63913', '#b8860b', '#078a56'];
  const light = n => steps.forEach((l, i) => { l.className = i < n ? 'done' : i === n ? 'on' : ''; l.style.setProperty('--c', STEP[i]); });
  let ordered = false;
  function order() {
    ordered = true; run.disabled = true; const at = { t: 0 }, tl = gsap.timeline({ onComplete: () => { run.disabled = false; run.lastChild.textContent = 'Run it again'; } });
    const fly = (r, d = 1.05) => tl.to(at, { t: 1, duration: d, ease: 'power2.inOut', onStart: () => { at.t = 0; }, onUpdate: () => { ROUTE[r].getPoint(at.t, parcel.position); parcel.rotation.set(at.t * 6.28, at.t * 3.14, 0); } }).set(at, { t: 0 });
    const hop = (i, h = .55) => tl.to(mods[i], { hop: h, duration: .18, ease: 'power2.out' }).to(mods[i], { hop: 0, duration: .55, ease: 'bounce.out' });
    parcel.position.copy(ROUTE['2-7'].v0);
    tl.call(light, [0]).to(parcel.scale, { x: 1, y: 1, z: 1, duration: .5, ease: 'back.out(2.5)' }, '<'); hop(2);
    tl.call(light, [1]); fly('2-7'); tl.to(mods[7], { ring: 1, duration: .1 }).to(mods[7], { ring: 0, duration: 1.1, ease: 'power1.in' });
    tl.call(light, [2]).call(() => onKey('1')); hop(7, .4); fly('7-2');
    tl.call(light, [3]); fly('2-0'); tl.to(parcel.scale, { x: .001, y: .001, z: .001, duration: .25 }); hop(0, .7); tl.call(() => { light(4); burst(); }, null, '<.05').to({}, { duration: .8 });
  }
  run.addEventListener('click', order);

  /* ---------- choreography: one pose per section. w,h = size to fit; tx,ty,rz = device angles; at(i) = where module i sits ---------- */
  const away = i => ({ p: [(i % 3 - 1) * 2.6, (1 - Math.floor(i / 3)) * 2.6, -5], s: 0 }), flat = i => ({ p: mods[i].home.toArray(), s: 1 }), only = (...m) => i => { const n = m.indexOf(i + 1); return n < 0 ? away(i) : { p: [(n - (m.length - 1) / 2) * 1.12, 0, 0], s: 1 }; };
  const POSE = {
    hero: { sh: 3.3, w: 4.35, h: 3.35, tx: -.94, ty: 0, rz: .62, at: flat, open: 0, hover: 1 },
    platform: { sh: 4.2, w: 5.35, h: 5.0, tx: -1.08, ty: 0, rz: .78, y: -.75, at: i => ({ p: spot(i).toArray(), s: 1 }), open: 1, hover: 0 },
    core: { sh: 2.3, shy: 1.15, w: 2.45, h: 1.75, tx: -.72, ty: 0, rz: .30, at: only(1, 2), open: 0, caps: 1, hover: 0 },
    ivr: { sh: 1.15, w: 1.5, h: 1.42, tx: -.62, ty: 0, rz: -.42, at: only(8), open: 0, hover: 0 },
    video: { sh: 1.15, w: 1.62, h: 1.5, tx: -.42, ty: -.62, rz: .2, at: only(7), open: 0, hover: 0 },
    agents: { sh: 3.3, w: 4.3, h: 3.7, tx: -.98, ty: 0, rz: -.7, at: flat, open: 0, wave: 1, hover: 1 },
    end: { sh: 3.3, w: 4.3, h: 1.9, tx: -1.32, ty: 0, rz: .5, at: flat, open: 0, hover: 1 } };
  const stops = $$('.stage').map(el => ({ el, ...POSE[el.dataset.state] })), qa = new THREE.Quaternion();

  let vw, vh, k, quality = 1, slow = 0, pageH;
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, cam)); composer.addPass(new OutputPass()); composer.addPass(new SMAAPass());
  function size() { const d = Math.max(1.5, Math.min(devicePixelRatio, vw < 821 ? 1.75 : 2)) * quality;   // at least 1.5 so thin metal rims stay smooth
    renderer.setPixelRatio(d); renderer.setSize(vw, vh, false); composer.setPixelRatio(d); composer.setSize(vw, vh); }
  /* ---------- playground: technology blocks with real physics ---------- */
  const playEl = $('#play'), yard = new THREE.Group(), world = new CANNON.World({ gravity: new CANNON.Vec3(0, -16, 0) }), toy = [], walls = [], YAW = .3; yard.rotation.x = YAW; yard.visible = false; scene.add(yard); world.allowSleep = true; world.defaultContactMaterial.friction = .35; world.defaultContactMaterial.restitution = .32;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 9), new THREE.ShadowMaterial({ color: '#2a1766', opacity: .22 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; yard.add(ground);
  for (const [x, y, z, a] of [[1, 0, 0, -Math.PI / 2], [0, 1, 0, 0], [0, 1, 0, Math.PI / 2], [0, 1, 0, -Math.PI / 2], [0, 1, 0, Math.PI]]) { const b = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() }); b.quaternion.setFromAxisAngle(new CANNON.Vec3(x, y, z), a); world.addBody(b); walls.push(b); }   // floor, back, left, right, front
  const LOGOS = ['csharp', 'dotnet', 'java', 'spring', 'typescript', 'nextjs', 'react', 'postgresql', 'redis', 'docker', 'gitlab', 'claude', 'playwright', 'grafana', 'asterisk', 'python', 'linux', 'prometheus', 'opentelemetry', 'github', 'vitest', 'nginx'];
  let yw = 0, yh = 0, side = 1, dropped = false, held = null; const goal = new THREE.Vector3();
  function stock() {
    const cube = new RoundedBoxGeometry(1, 1, 1, 4, .13), ball = new THREE.SphereGeometry(.5, 32, 20);
    LOGOS.forEach((n, i) => { const cv = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }), x = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; x.fillStyle = '#fff'; x.fillRect(0, 0, 256, 256); const im = new Image(); im.onload = () => { x.drawImage(im, 52, 52, 152, 152); tex.needsUpdate = true; }; im.src = `logos/${n}.svg`; add(cube, P({ map: tex, ...gloss }), side, new CANNON.Box(new CANNON.Vec3(side / 2, side / 2, side / 2)), i); });
    HUE.concat(HUE).forEach((h, i) => { const d = side * (.34 + .2 * ((i * 7) % 5) / 5); add(ball, P({ color: h, ...gloss }), d, new CANNON.Sphere(d / 2), i + 22); });
    function add(geo, m, d, shape, i) { const mesh = new THREE.Mesh(geo, m), body = new CANNON.Body({ mass: d * d * d * 2 + .1, shape, linearDamping: .05, angularDamping: .12, sleepSpeedLimit: .25, sleepTimeLimit: .6 }); mesh.scale.setScalar(d); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.body = body; body.position.set((Math.random() - .5) * (yw - side * 2), yh / 2 + 1 + i * .42, (Math.random() - .5) * .8); body.quaternion.setFromEuler(Math.random() * 6, Math.random() * 6, Math.random() * 6); body.angularVelocity.set(Math.random() * 6 - 3, Math.random() * 6 - 3, 0); yard.add(mesh); world.addBody(body); toy.push({ mesh, body }); }
  }
  function toys(dt) {
    const off = (scrollY + vh / 2 - yard.userData.cy) / vh; yard.visible = Math.abs(off) < 1.25; if (!yard.visible) return; if (!dropped && Math.abs(off) < .62) { dropped = true; stock(); if (calm) for (let i = 0; i < 420; i++) world.step(1 / 60); }
    if (held) { const b = held.body, d = goal.clone().sub(new THREE.Vector3().copy(b.position)); b.wakeUp(); b.velocity.set(d.x * 13, d.y * 13, d.z * 13); b.angularVelocity.scale(.92, b.angularVelocity); }
    if (dropped) { world.step(1 / 60, dt, 3); for (const o of toy) { o.mesh.position.copy(o.body.position); o.mesh.quaternion.copy(o.body.quaternion); if (o.body.position.y < -yh) o.body.position.set(0, yh / 2, 0); } }
  }
  const pick = e => { aim(e); ray.setFromCamera(ptr, cam); return ray.intersectObjects(toy.map(o => o.mesh))[0]; }, dragPlane = new THREE.Plane(), reach = e => { aim(e); ray.setFromCamera(ptr, cam); if (ray.ray.intersectPlane(dragPlane, goal)) { yard.worldToLocal(goal); goal.y = Math.max(goal.y, -yh / 2 + side * .6); goal.x = THREE.MathUtils.clamp(goal.x, -yw / 2 + side, yw / 2 - side); } };
  playEl.addEventListener('pointerdown', e => { const h = pick(e); if (!h) return; held = toy.find(o => o.mesh === h.object); held.body.velocity.y += 5; held.body.wakeUp(); dragPlane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1), h.point); reach(e); if (e.pointerType === 'mouse') { e.preventDefault(); playEl.setPointerCapture(e.pointerId); } });
  playEl.addEventListener('pointermove', e => { if (held) reach(e); else if (e.pointerType === 'mouse') playEl.style.cursor = pick(e) ? 'grab' : ''; });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { held = null; });
  $('#shake').addEventListener('click', () => toy.forEach(({ body: b }) => { b.wakeUp(); b.velocity.set(Math.random() * 10 - 5, 6 + Math.random() * 7, Math.random() * 2 - 1); b.angularVelocity.set(Math.random() * 14 - 7, Math.random() * 14 - 7, Math.random() * 14 - 7); }));

  function layout() {
    vw = document.documentElement.clientWidth; vh = canvas.clientHeight; k = VIEW / vh; pageH = document.documentElement.scrollHeight; size(); cam.aspect = vw / vh; cam.updateProjectionMatrix(); bu.res.value.set(vw, vh); bu.rad.value = vw < 621 ? 32 : 48; bu.e.value = BANDS.map(b => b.el.getBoundingClientRect().top + scrollY);
    { const r = playEl.getBoundingClientRect(); yw = r.width * k; yh = r.height * k; if (!dropped) side = Math.max(.52, Math.min(1.02, yw / 11.5)); yard.userData.cy = r.top + scrollY + r.height / 2; yard.position.set(0, -yard.userData.cy * k, -.4);
      const fl = -yh / 2 + .55; ground.position.y = fl; walls[0].position.set(0, fl, 0); walls[1].position.set(0, 0, -1.15); walls[2].position.set(-yw / 2 + .2, 0, 0); walls[3].position.set(yw / 2 - .2, 0, 0); walls[4].position.set(0, 0, 1.15); toy.forEach(o => o.body.wakeUp()); }
    for (const s of stops) { const r = s.el.getBoundingClientRect(), st = getComputedStyle(s.el), box = s.el.parentElement, pb = box.getBoundingClientRect(), pad = getComputedStyle(box);
      s.stick = st.position === 'sticky' ? parseFloat(st.top) : null; s.y0 = s.stick === null ? r.top + scrollY : pb.top + scrollY + parseFloat(pad.paddingTop); s.run = Math.max(0, pb.height - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom) - r.height); s.tall = r.height; s.cy = s.y0 + s.tall / 2; s.x = (r.left + r.width / 2 - vw / 2) * k; s.size = Math.min(r.width * k / s.w, r.height * k / s.h) * .94; }
  }

  /* ---------- input ---------- */
  const NAME = ['Factory stock', 'QR traceability', 'Sales', 'AI adviser', 'Facebook', 'Ads', 'Golden Hour video', 'IVR calls', 'Finance'], GOTO = ['#core', '#core', '#platform', '#platform', '#platform', '#platform', '#video', '#ivr', '#platform'];
  const tip = $('#tip'); let spinV = 0, spinA = 0, grab = null, moved = 0, over = -1;
  for (const s of stops) { const st = s.el.dataset.state; if (st === 'ivr') continue;
    s.el.addEventListener('mousedown', e => e.preventDefault());   // dragging must not select text
    s.el.addEventListener('pointerdown', e => { grab = e.clientX; moved = 0; });
    s.el.addEventListener('pointermove', e => { aim(e); if (e.pointerType === 'mouse') { ray.setFromCamera(ptr, cam); const h = device.visible && ray.intersectObjects(mods.map(m => m.g), true)[0]?.object; over = h ? mods.findIndex(m => { let o = h; while (o && o !== m.g) o = o.parent; return o; }) : -1; tip.style.opacity = +(over >= 0); if (over >= 0) { tip.textContent = NAME[over]; tip.style.setProperty('--c', ['#078a56', '#08788a', '#c8540a', '#6a35f5', '#1262d8', '#8f6a00', '#d01c70', '#d63913', '#437a08'][over]); tip.style.transform = `translate(${Math.min(e.clientX + 16, vw - 180)}px,${e.clientY + 18}px)`; } } });
    s.el.addEventListener('pointerleave', () => { over = -1; tip.style.opacity = 0; });
    s.el.addEventListener('click', () => { if (moved < 6 && over >= 0 && ['hero', 'platform', 'agents', 'end'].includes(st)) { tip.style.opacity = 0; lenis ? lenis.scrollTo(GOTO[over]) : $(GOTO[over]).scrollIntoView(); } }); }
  addEventListener('pointermove', e => { if (grab === null) return; const d = e.clientX - grab; grab = e.clientX; moved += Math.abs(d); spinV = d * .0075; spinA += spinV; });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { grab = null; });

  const lenis = calm ? null : new Lenis({ lerp: .1, anchors: true }), ptr = new THREE.Vector2(9, 9), look = { x: 0, y: 0 }, ray = new THREE.Raycaster(), stage = $('[data-state=ivr]'), hit = new THREE.Vector3(), plane = new THREE.Plane(), nrm = new THREE.Vector3();
  const aim = e => ptr.set(e.clientX / vw * 2 - 1, 1 - e.clientY / vh * 2);
  addEventListener('pointermove', aim); document.documentElement.addEventListener('pointerleave', () => ptr.set(9, 9));
  const hitKey = e => { aim(e); ray.setFromCamera(ptr, cam); let o = ray.intersectObject(mods[7].g, true)[0]?.object; while (o && !o.userData.key) o = o.parent; return o?.userData.key; };
  stage.addEventListener('pointermove', e => { stage.style.cursor = hitKey(e) !== undefined ? 'pointer' : ''; });
  stage.addEventListener('click', e => { const n = hitKey(e); if (n !== undefined) press(n); });

  const mix = THREE.MathUtils.lerp, ease = (a, b, x) => THREE.MathUtils.smootherstep(x, a, b), num = (o, n) => o[n] ?? 0; let last = 0, lastMs = 0, intro = calm ? 1 : 0;
  function frame(ms) {
    lenis?.raf(ms); const t = calm ? 3 : ms / 1000, dt = Math.min(.05, t - last); last = t; const real = Math.min(.05, (ms - lastMs) / 1000); lastMs = ms; const c = scrollY + vh / 2, cy = -c * k;
    for (const s of stops) if (s.stick !== null) s.cy = s.y0 + Math.max(0, Math.min(s.run, scrollY + s.stick - s.y0)) + s.tall / 2;   // stay beside the text, like the sticky stage in the page
    let j = 0; while (j < stops.length - 2 && c > stops[j + 1].cy) j++; const A = stops[j], B = stops[j + 1], raw = Math.max(0, Math.min(1, (c - A.cy) / (B.cy - A.cy))), far = B.cy - A.cy > vh * 2.2, e = far ? +(raw > .5) : ease(.32, .68, raw), g = n => mix(num(A, n), num(B, n), e);
    cam.position.set(0, cy, DIST); cam.lookAt(0, cy, 0); key.position.set(-4, cy + 7, 7); key.target.position.set(0, cy, 0);
    if (Math.abs(ptr.x) < 1.01 && !calm) { look.x += (ptr.x - look.x) * .05; look.y += (ptr.y - look.y) * .05; } else { look.x *= .96; look.y *= .96; }
    intro = Math.min(1, intro + dt / 1.6); const inn = 1 - (1 - intro) ** 4;
    device.position.set(g('x'), -mix(A.cy, B.cy, e) * k + (calm ? 0 : Math.sin(t * .7) * .04), 0); const gone = ease(.0, .9, 4 * e * (1 - e)); device.visible = gone < .97; if (gone > .9) spinA = spinV = 0; device.scale.setScalar(Math.max(.001, g('size') * mix(.9, 1, inn) * (1 - gone)));   // folds away between sections, so it never crosses text
    shade.scale.set(g('sh'), e < .5 ? num(A, 'shy') || num(A, 'sh') : num(B, 'shy') || num(B, 'sh'), 1); shade.position.z = -.42; shade.material.opacity = .42 * (1 - gone) * Math.min(1, mods.reduce((a, m) => a + Math.min(1, m.drop), 0) / 9);
    device.rotation.set(g('tx') - look.y * .1 + (1 - inn) * .35, g('ty') + look.x * .12, 0); turn.rotation.z = g('rz') + (calm ? 0 : Math.sin(t * .22) * .07) + (1 - inn) * -.7 + spinA; if (grab === null) { spinA += spinV; spinV *= .955; } turn.position.z = g('y');
    device.updateMatrixWorld(true); const sp = device.position.clone().project(cam); bu.at.value.set(sp.x * .5 + .5, sp.y * .5 + .5); bu.top.value = scrollY; bu.time.value = t;
    if (scene.environmentRotation) scene.environmentRotation.set(0, .25 + look.x * .5 + scrollY / vh * .55 + (calm ? 0 : Math.sin(t * .25) * .25), 0);

    const hover = g('hover'); let near = null; // the module under the pointer rises
    if (hover > .5 && Math.abs(ptr.x) < 1.01) { ray.setFromCamera(ptr, cam); turn.getWorldQuaternion(qa); nrm.set(0, 0, 1).applyQuaternion(qa); turn.getWorldPosition(hit); plane.setFromNormalAndCoplanarPoint(nrm, hit); if (ray.ray.intersectPlane(plane, hit)) near = turn.worldToLocal(hit.clone()); }
    mods.forEach((m, i) => { const s = Math.max(0, Math.min(1, raw + (i % 3 - 1) * .035 + (Math.floor(i / 3) - 1) * .025)), q = far ? e : ease(.32, .68, s), a = A.at(i), b = B.at(i), arc = Math.sin(q * Math.PI);
      const want = (near ? .34 * Math.exp(-((near.x - m.home.x) ** 2 + (near.y - m.home.y) ** 2) * 1.5) * hover : 0) + g('wave') * (.24 + .24 * Math.sin(t * 1.1 + i * 2.1)); m.lift += (want - m.lift) * Math.min(1, dt * 7);
      m.g.position.set(mix(a.p[0], b.p[0], q), mix(a.p[1], b.p[1], q), mix(a.p[2], b.p[2], q) + m.lift + arc * .5 * (i % 2 ? 1 : .4)); const sc = mix(a.s, b.s, q); m.g.scale.setScalar(Math.max(.001, sc)); m.g.visible = sc > .02 && m.drop > 0; m.g.rotation.set(0, 0, arc * (i % 2 ? .5 : -.5) + Math.sin(t * 46) * .1 * m.ring); m.g.position.z += m.hop;
      if (m.drop < 1) { const f = 1 - m.drop; m.g.position.z += f * 7; m.g.position.x += f * (i % 3 - 1) * 1.6; m.g.position.y += f * (1 - Math.floor(i / 3)) * 1.6; m.g.rotation.set(f * 5 * (i % 2 ? 1 : -1), f * 4, f * 3); }
      const o = g('open'); m.inner.position.z = o * .52; if (m.cap) m.cap.position.z = o * 1.05 + g('caps') * .62; });
    flow.a.value = Math.max(0, g('open') * 4 - 3); flow.time.value = t;
    if (mods[0].g.visible) bins.forEach((b, i) => { b.position.z = binZ + .05 + .06 * Math.sin(t * .9 + (i % 6) * .9 + Math.floor(i / 6) * 1.7) - .02; });
    focus.rotation.z = calm ? 0 : Math.sin(t * .5) * .9 + scrollY / vh * 1.2; dial.rotation.z = -scrollY / vh * 1.6 + (calm ? 0 : t * .12);
    if (!ordered && !calm && g('open') > .9 && Math.abs(c - B.cy) > vh * .1 && Math.abs(c - stops[1].cy) < vh * .32) order();
    if (bits.visible) { let alive = 0; bit.forEach((b, i) => { if (b.life > 0) { b.life -= real; b.v.y -= 9 * real; b.v.multiplyScalar(1 - real * .9); b.p.addScaledVector(b.v, real); b.r.x += real * 7; b.r.y += real * 5; alive++; } dummy.position.copy(b.p); dummy.rotation.copy(b.r); dummy.scale.setScalar(Math.max(.0001, Math.min(1, b.life * 2))); dummy.updateMatrix(); bits.setMatrixAt(i, dummy.matrix); }); bits.instanceMatrix.needsUpdate = true; bits.visible = alive > 0; }
    toys(real);
    slow = Math.max(0, slow + (dt > .026 ? 1 : -2)); if (slow > 45 && quality > .5) { quality -= .17; slow = 0; size(); }   // drop resolution on slow machines
    composer.render(dt);
  }

  document.documentElement.classList.add('gl'); layout();   // class first: it reveals the playground, which layout measures
  loadNote.textContent = '';
  let timer; const relayout = () => { clearTimeout(timer); timer = setTimeout(() => { if (document.documentElement.clientWidth !== vw || document.documentElement.scrollHeight !== pageH || canvas.clientHeight !== vh) layout(); }, 100); };
  new ResizeObserver(relayout).observe(document.body); addEventListener('resize', relayout);
  renderer.setAnimationLoop(frame);
  if (!calm) mods.forEach((m, i) => gsap.to(m, { drop: 1, duration: 1.15, delay: .15 + [4, 0, 8, 2, 6, 1, 7, 3, 5][i] * .1, ease: 'bounce.out' }));   // opening: the modules drop in one by one
}
