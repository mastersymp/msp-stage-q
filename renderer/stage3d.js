// 3D virtual stage: the same rig as the 2D view, in a room you can orbit around.
// Beams are haze cones, the brightest fixtures light the floor and backdrop with real
// spotlights, and moving heads show a target ring where they point. Drag a mover (or
// its ring) to aim it; drag empty space to orbit, right-drag / Shift-drag to pan,
// scroll to zoom, double-click to reset the view.
import * as T from './vendor/three.min.js';
import { fixtureLight, sectionLights, sectionGroups, sectionCount, drawnShape, faceOf, facePatches, faceShare, DEFAULT_STAGE, pressMoved, addsToPick } from './stage.js';
import { trussEnds, trussCentre } from './truss.js';
import { fixturePos, beamDir, beamHit, beamHalfAngle, stageSize, mountOf, panTiltDegrees, isMover } from './aim.js';
import { geometry, patches } from './beam-layout.js';
import { setOf, setId, backWallZ, polyBox, houseFloor } from './stage-set.js';
import { buildSet, deckTop, screens } from './set-mesh.js';
import { paintScreen } from './set-front.js';
import { typeOf, lookKind, isMoverType, drawGobo, rayAngles, DERBY_COLOURS, LASER_COLOURS } from './looks.js';

const MAX_SPOTS = 12;   // real spotlights (the rest get a painted pool)
const LIGHT_GAIN = 10;
const UP = new T.Vector3(0, 1, 0), DOWN = new T.Vector3(0, -1, 0);
// How each look renders in 3D: haze-cone edge softness (higher = softer) and brightness,
// and the real spotlight's penumbra (1 = soft edge) and angle (x the beam's half-angle).
const LOOK3D = {
  wash:   { soft: 2.6, gain: 0.8, pen: 1, ang: 1.6 },
  flood:  { soft: 2.2, gain: 1, pen: 1, ang: 1.5 },
  pixel:  { soft: 1.6, gain: 0.9, pen: 0.8, ang: 1.3 },
  spot:   { soft: 1, gain: 0.8, pen: 0.15, ang: 1.1 },
  gobo:   { soft: 1, gain: 0.5, pen: 0.15, ang: 1.1, gobo: true },
  beam:   { soft: 0.35, gain: 2.2, pen: 0.1, ang: 1.2, minHaze: 0.35 },
  laser:  { rays: 9 },
  flower: { rays: 14 },
  haze:   { puffs: true },
  none:   {},
};
const MAX_RAYS = 14;
// Lights with separately coloured sections (LED bars): the length of the lit strip in metres, and
// how many beams / patches of light on the set they are mixed down to when they have more sections.
const STRIP = 0.92, MAX_SECTION_BEAMS = 16, MAX_SECTION_POOLS = 4;
// How long the longest side of a laid-out panel's face is, in metres; other lights' faces are 0.3 m.
const panelSize = (g) => Math.max(0.3, Math.min(STRIP, g.size * 0.11));

const BEAM_VERT = `
varying float vAlong; varying vec3 vN; varying vec3 vV;
void main() {
  vAlong = -position.y;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const BEAM_FRAG = `
uniform vec3 uColor; uniform float uI; uniform float uHaze; uniform float uSoft; uniform float uGain;
varying float vAlong; varying vec3 vN; varying vec3 vV;
void main() {
  float edge = pow(abs(dot(normalize(vN), normalize(vV))), uSoft);
  float fall = 1.0 - clamp(vAlong, 0.0, 1.0);
  float a = uI * uHaze * uGain * (0.1 + 0.85 * pow(fall, 1.6)) * edge;
  gl_FragColor = vec4(uColor * a, 1.0);
}`;

// All of a light's section beams (and all its section glows) in one mesh each, so a bar costs
// the same number of draw calls however many sections it has. aColor = colour x brightness.
const SECTION_BEAM_VERT = `
attribute vec2 aOff; attribute vec3 aColor;
uniform float uRad; uniform float uLen;
varying float vAlong; varying vec3 vN; varying vec3 vV; varying vec3 vC;
void main() {
  vAlong = -position.y; vC = aColor;
  float r = mix(min(0.03, uRad), uRad, vAlong);
  vec4 wp = modelMatrix * vec4(aOff.x + position.x * r, position.y * uLen, aOff.y + position.z * r, 1.0);
  vN = normalize(mat3(modelMatrix) * vec3(position.x, 0.0, position.z));
  vV = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const SECTION_BEAM_FRAG = `
uniform float uHaze; uniform float uSoft; uniform float uGain;
varying float vAlong; varying vec3 vN; varying vec3 vV; varying vec3 vC;
void main() {
  float edge = pow(abs(dot(normalize(vN), normalize(vV))), uSoft);
  float fall = 1.0 - clamp(vAlong, 0.0, 1.0);
  gl_FragColor = vec4(vC * uHaze * uGain * (0.1 + 0.85 * pow(fall, 1.6)) * edge, 1.0);
}`;
const SECTION_GLOW_VERT = `
attribute vec2 aOff; attribute vec3 aColor;
uniform float uSize;
varying vec2 vP; varying vec3 vC;
void main() {
  vP = position.xy; vC = aColor;
  vec4 mv = viewMatrix * modelMatrix * vec4(aOff.x, 0.0, aOff.y, 1.0);
  mv.xy += position.xy * uSize;
  gl_Position = projectionMatrix * mv;
}`;
const SECTION_GLOW_FRAG = `
varying vec2 vP; varying vec3 vC;
void main() {
  float d = 1.0 - min(1.0, length(vP));
  gl_FragColor = vec4(vC * d * d, 1.0);
}`;

// spots: where each beam is on the light, [across, up its face] in metres.
const rowSpots = (n) => Array.from({ length: n }, (_, i) => [((i + 0.5) / n - 0.5) * STRIP, 0]);
function sectionGeometry(spots, verts, index) {
  const pos = [], off = [], idx = [];
  const each = verts.length / 3;
  for (let i = 0; i < spots.length; i++) {
    pos.push(...verts);
    for (let v = 0; v < each; v++) off.push(...spots[i]);
    for (const v of index) idx.push(v + i * each);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aOff', new T.Float32BufferAttribute(off, 2));
  geo.setAttribute('aColor', new T.Float32BufferAttribute(new Float32Array(pos.length), 3));
  geo.setIndex(idx);
  return geo;
}
// open cones, unit size, pointing down -Y
function sectionBeamGeometry(spots, seg = 28) {
  const verts = [], index = [];
  for (let k = 0; k <= seg; k++) {
    const a = (k / seg) * Math.PI * 2, x = Math.sin(a), z = Math.cos(a);
    verts.push(x, 0, z, x, -1, z);
    if (k < seg) { const j = k * 2; index.push(j, j + 1, j + 2, j + 2, j + 1, j + 3); }
  }
  return sectionGeometry(spots, verts, index);
}
const sectionGlowGeometry = (spots) => sectionGeometry(spots, [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [0, 1, 2, 0, 2, 3]);
// the lit strip on the bar: one tile per section
function sectionLensGeometry(n) {
  const w = STRIP / n, hw = (w - Math.min(0.015, w * 0.2)) / 2, y = 0.01, z = 0.035;
  const pos = [], idx = [];
  for (let i = 0; i < n; i++) {
    const c = ((i + 0.5) / n - 0.5) * STRIP, b = i * 8;
    for (const sy of [-y, y]) pos.push(c - hw, sy, -z, c + hw, sy, -z, c + hw, sy, z, c - hw, sy, z);
    idx.push(0 + b, 1 + b, 2 + b, 0 + b, 2 + b, 3 + b); // the face light comes out of
    for (let k = 0; k < 4; k++) { const m = (k + 1) % 4; idx.push(k + b, k + 4 + b, m + b, m + b, k + 4 + b, m + 4 + b); }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(pos.length), 3));
  geo.setIndex(idx);
  return geo;
}
// the face of a light with a beam layout: a flat LED per dot, `size` metres across the longest side
function faceGeometry(g, size) {
  const pos = [], idx = [], k = g.round ? 12 : 4, r = g.dot * size * (g.round ? 0.44 : 0.62); // 0.62: to a square's corners
  g.dots.forEach((p, i) => {
    for (let v = 0; v < k; v++) { const a = ((v + 0.5) / k) * Math.PI * 2; pos.push(p.x * size + Math.cos(a) * r, 0, -p.y * size + Math.sin(a) * r); }
    for (let v = 1; v < k - 1; v++) idx.push(i * k, i * k + v, i * k + v + 1);
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(pos.length), 3));
  geo.setIndex(idx);
  return geo;
}
// Give each section's vertices its colour: fn(section) -> [r, g, b].
function paintSections(geo, name, list, fn) {
  const at = geo.attributes[name], each = at.count / list.length;
  list.forEach((s, i) => { const c = fn(s); for (let v = 0; v < each; v++) at.setXYZ(i * each + v, c[0], c[1], c[2]); });
  at.needsUpdate = true;
}
const X_AXIS = new T.Vector3(1, 0, 0), Z_AXIS = new T.Vector3(0, 0, 1);
// Turn a bar about its own beam so it lies left to right as the audience sees it, with its first
// section on the left (as in 2D), whether it hangs or stands on the floor. q already aims it.
function levelBar(q, dir) {
  const want = X_AXIS.clone().addScaledVector(dir, -X_AXIS.dot(dir));
  if (want.lengthSq() < 1e-4) return; // pointing straight along itself: any way round will do
  const x = X_AXIS.clone().applyQuaternion(q);
  const turn = Math.atan2(new T.Vector3().crossVectors(x, want).dot(dir), x.dot(want));
  q.premultiply(new T.Quaternion().setFromAxisAngle(dir, turn));
}

function radialTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, inner); gr.addColorStop(0.35, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new T.CanvasTexture(c); return t;
}

function labelSprite(text) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  g.font = '28px Figtree, system-ui, sans-serif';
  const w = Math.ceil(g.measureText(text).width) + 16;
  c.width = w; c.height = 40;
  g.font = '28px Figtree, system-ui, sans-serif';
  g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, 0, w, 40);
  g.fillStyle = '#c9cfda'; g.textBaseline = 'middle'; g.fillText(text, 8, 21);
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
  const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.scale.set((w / 40) * 0.28, 0.28, 1);
  sp.renderOrder = 10;
  return sp;
}

const imgCache = new Map();
function loadImage(src) {
  if (!src) return null;
  let img = imgCache.get(src);
  if (!img) { img = new Image(); img.src = src; imgCache.set(src, img); if (imgCache.size > 3) imgCache.delete(imgCache.keys().next().value); }
  return img.complete && img.naturalWidth ? img : null;
}

// Triangles from set-mesh.js as a three.js shape.
function trisGeometry(t) {
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(t.pos, 3));
  geo.setAttribute('normal', new T.Float32BufferAttribute(t.nor, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(t.col, 3));
  if (t.uv.length) geo.setAttribute('uv', new T.Float32BufferAttribute(t.uv, 2));
  return geo;
}

export class Stage3D {
  constructor(canvas, { editable = false, onSelect, onMove, onAim, onPick, key = '' } = {}) {
    this.canvas = canvas;
    this.editable = editable;
    this.onSelect = onSelect;
    this.onMove = onMove;
    this.onAim = onAim;
    this.onPick = onPick; // as in StageView
    this.press = null;
    this.key = key;
    this.selectedId = null;
    this.selected = new Set();
    this.readout = null;
    this.failed = false;
    this.fixtures = [];
    this.items = new Map();
    this.ptr = null;
    this.cam = this.loadCam();
    canvas.addEventListener('mousedown', (e) => this.down(e));
    window.addEventListener('mousemove', (e) => this.move(e));
    window.addEventListener('mouseup', (e) => this.up(e));
    canvas.addEventListener('mousemove', (e) => this.hover(e));
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.cam.r = Math.max(2, Math.min(80, this.cam.r * Math.exp(e.deltaY * 0.0012))); this.saveCam(); }, { passive: false });
    canvas.addEventListener('dblclick', (e) => { if (!(this.onPick ? this.lightAt(e) : this.pick(e))) { this.cam = this.defaultCam(); this.saveCam(); } });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // ---------------------------------------------------------------- camera
  defaultCam() {
    const S = stageSize(this.stage || DEFAULT_STAGE), set = setOf(this.stage), r = Math.max(S.w, S.d) * 1.02, y = S.h * 0.36, z = S.d * 0.5;
    let phi = 1.28;
    if (set) { // over the heads of a raked audience, not under its floor
      const over = houseFloor(set, z + r * Math.sin(phi)) + 3 - y;
      phi = Math.min(phi, Math.acos(Math.max(0, Math.min(0.9, over / r))));
    }
    return { theta: 0, phi, r, t: [0, y, z] };
  }
  loadCam() {
    try { const c = JSON.parse(localStorage.getItem(`msp-3d-cam-${this.key}`) || 'null'); if (c && Number.isFinite(c.r)) return c; } catch { /* */ }
    return null;
  }
  saveCam() { if (this.key) try { localStorage.setItem(`msp-3d-cam-${this.key}`, JSON.stringify(this.cam)); } catch { /* */ } }
  resetView() { this.cam = this.defaultCam(); this.saveCam(); }
  applyCam() {
    const c = this.cam;
    const sp = Math.sin(c.phi);
    this.camera.position.set(c.t[0] + c.r * sp * Math.sin(c.theta), c.t[1] + c.r * Math.cos(c.phi), c.t[2] + c.r * sp * Math.cos(c.theta));
    this.camera.lookAt(c.t[0], c.t[1], c.t[2]);
  }

  // ---------------------------------------------------------------- set-up
  init() {
    try {
      this.renderer = new T.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'default' });
    } catch (e) {
      console.warn('3D view unavailable', e);
      this.failed = true;
      return false;
    }
    this.renderer.outputColorSpace = T.SRGBColorSpace;
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(45, 1, 0.1, 300);
    this.ambient = new T.AmbientLight(0xffffff, 0.3);
    this.scene.add(this.ambient);
    this.spots = [];
    for (let i = 0; i < MAX_SPOTS; i++) {
      const s = new T.SpotLight(0xffffff, 0, 0, 0.3, 0.9, 1.3); // soft edge, brighter in the middle, falls off with distance
      this.scene.add(s); this.scene.add(s.target);
      this.spots.push(s);
    }
    this.glowTex = radialTexture();
    this.poolTex = radialTexture('rgba(255,255,255,0.9)');
    this.goboTexs = new Map();
    this.setGroup = new T.Group(); this.scene.add(this.setGroup);
    this.fxGroup = new T.Group(); this.scene.add(this.fxGroup);
    this.bodyMat = new T.MeshStandardMaterial({ color: 0x24262b, roughness: 0.55, metalness: 0.35 });
    this.selMat = new T.MeshStandardMaterial({ color: 0x24262b, roughness: 0.55, metalness: 0.35, emissive: 0x6a5400 });
    this.trussMat = new T.MeshStandardMaterial({ color: 0x9a9da3, roughness: 0.4, metalness: 0.7 });
    return true;
  }

  buildSet(stage) {
    const S = stageSize(stage), set = setOf(stage);
    const img = loadImage(stage.backdrop);
    const key = `${S.w}|${S.d}|${S.h}|${stage.wall}|${stage.floorTone}|${stage.background}|${img ? stage.backdrop.length : 0}|${setId(set)}`;
    if (key === this.setKey) return;
    this.setKey = key;
    for (const o of [...this.setGroup.children]) { this.setGroup.remove(o); o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }
    this.scene.background = new T.Color(stage.background || DEFAULT_STAGE.background);
    const floorMat = new T.MeshStandardMaterial({ color: new T.Color(stage.floorTone || DEFAULT_STAGE.floorTone), roughness: 0.62, metalness: 0.05 }); // a little sheen, like a stage deck
    if (!this.floorLm) {
      const c = document.createElement('canvas'); c.width = 256; c.height = 192;
      this.floorLmCanvas = c;
      this.floorLm = new T.CanvasTexture(c);
    }
    floorMat.lightMap = this.floorLm; floorMat.lightMapIntensity = 2.4;
    let floor;
    if (set) floor = new T.Mesh(trisGeometry(deckTop(set, S)), floorMat); // the deck's real shape
    else { floor = new T.Mesh(new T.PlaneGeometry(S.w, S.d), floorMat); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, S.d / 2); }
    this.setGroup.add(floor);
    if (set) this.addSet(set);
    // the room in front of the stage (audience), a little lower and darker
    const house = new T.Mesh(new T.PlaneGeometry(S.w * 3, 24), new T.MeshStandardMaterial({ color: 0x15161a, roughness: 1 }));
    house.rotation.x = -Math.PI / 2; house.position.set(0, -0.9, S.d + 12);
    if (!set) this.setGroup.add(house);
    const lip = new T.Mesh(new T.PlaneGeometry(S.w, 0.9), new T.MeshStandardMaterial({ color: 0x111215, roughness: 1 }));
    lip.position.set(0, -0.45, S.d); if (!set) this.setGroup.add(lip);
    let wallMat;
    if (img) {
      const tex = new T.Texture(img); tex.colorSpace = T.SRGBColorSpace; tex.needsUpdate = true;
      wallMat = new T.MeshStandardMaterial({ map: tex, roughness: 0.9 });
      const aspect = img.naturalWidth / img.naturalHeight, wa = S.w / S.h;
      if (aspect > wa) { tex.repeat.set(wa / aspect, 1); tex.offset.set((1 - wa / aspect) / 2, 0); } else { tex.repeat.set(1, aspect / wa); tex.offset.set(0, (1 - aspect / wa) / 2); }
    } else wallMat = new T.MeshStandardMaterial({ color: new T.Color(stage.wall || DEFAULT_STAGE.wall), roughness: 0.9 });
    // Light the set: a soft light map of spill, wash and floor bounce on the backdrop,
    // multiplied by the backdrop's own colour (or image), so colours mix like on a real cyc.
    if (!this.wallLm) {
      const c = document.createElement('canvas'); c.width = 256; c.height = 128;
      this.wallLmCanvas = c;
      this.wallLm = new T.CanvasTexture(c);
    }
    wallMat.lightMap = this.wallLm;
    wallMat.lightMapIntensity = 4.5;
    // In a StageM room the backdrop is the room's own back wall; a backdrop picture stays stage-sized, in front of it.
    const backZ = backWallZ(stage), wide = set && set.room.walls && set.room.pts && !img ? polyBox(set.room.pts) : null;
    const F = this.wallFrame = wide ? { x: wide.x0, w: wide.x1 - wide.x0, y: -set.deck.h, h: set.room.top + set.deck.h } : { x: -S.w / 2, w: S.w, y: 0, h: S.h };
    const wall = new T.Mesh(new T.PlaneGeometry(F.w, F.h), wallMat);
    wall.position.set(F.x + F.w / 2, F.y + F.h / 2, (backZ || 0) + (set ? 0.01 : 0));
    wall.visible = backZ !== null; this.setGroup.add(wall);
    // black masking at the sides. It carries on past the front of the stage, along the audience
    // floor, so in a wide panel the room reaches both edges of the picture.
    const legLen = S.d + 24;
    for (const sx of set ? [] : [-1, 1]) { // one-sided, so you can see in when you orbit round the side
      const leg = new T.Mesh(new T.PlaneGeometry(legLen, S.h * 1.1), new T.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 1 }));
      leg.rotation.y = -sx * Math.PI / 2; leg.position.set(sx * S.w / 2, S.h * 0.55, legLen / 2);
      this.setGroup.add(leg);
    }
    this.surfaces = [floor, wall];
    // what colour the backdrop reflects (an image reflects roughly neutral)
    this.wallTint = img ? new T.Color(0.85, 0.85, 0.85) : new T.Color(stage.wall || DEFAULT_STAGE.wall);
  }

  // The gear, room and steps of a StageM plot: one mesh, plus a picture for each LED wall and screen.
  addSet(set) {
    const gear = new T.Mesh(trisGeometry(buildSet(set)), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.05 }));
    this.setGroup.add(gear);
    for (const s of screens(set).slice(0, 40)) {
      const c = document.createElement('canvas'); c.width = 512; c.height = Math.max(16, Math.min(1024, Math.round((512 * s.h) / s.w)));
      paintScreen(c.getContext('2d'), 0, 0, c.width, c.height, s.o.name, s.o.kind !== 'ledwall');
      const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
      const m = new T.Mesh(new T.PlaneGeometry(s.w, s.h), new T.MeshBasicMaterial({ map: tex }));
      m.position.set(s.x, s.y, s.z); m.rotation.y = s.turn; this.setGroup.add(m);
    }
  }

  buildFixtures(fixtures, stage) {
    const key = fixtures.map((f) => f.stage ? `${f.stage.stand ? 's' : ''}${f.id}:${f.stage.shape}:${sectionCount(f)}:${f.layout ? JSON.stringify(f.layout) : ''}:${f.name}:${mountOf(f.stage, stage)}:${f.stage.y.toFixed(3)}:${(f.stage.z ?? '').toString()}:${f.stage.x.toFixed(3)}` : '').join('|') + `|${stage.showLabels !== false}|${JSON.stringify(stage.size || {})}|${JSON.stringify(stage.trusses || [])}|${stage.floor}`;
    if (key === this.fxKey) return;
    this.fxKey = key;
    for (const o of [...this.fxGroup.children]) { o.traverse((m) => { if (m.userData.dispose) m.geometry.dispose(); }); this.fxGroup.remove(o); }
    for (const it of this.items.values()) it.dispose();
    this.items.clear();
    const labels = stage.showLabels !== false;
    for (const fx of fixtures) {
      if (!fx.stage) continue;
      const it = this.makeFixture(fx, labels);
      this.items.set(fx.id, it);
      this.fxGroup.add(it.root);
      if (fx.stage.stand) { // on a stand: a pole and three legs down to the floor
        const [x, y, z] = fixturePos(fx, stage);
        const bar = (a, b) => { const A = new T.Vector3(...a), B = new T.Vector3(...b), m = new T.Mesh(new T.CylinderGeometry(0.018, 0.018, Math.max(0.01, A.distanceTo(B)), 8), this.bodyMat); m.position.copy(A).add(B).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(UP, B.sub(A).normalize()); m.userData.dispose = true; this.fxGroup.add(m); };
        bar([x, y, z], [x, 0, z]);
        for (let i = 0; i < 3; i++) bar([x, 0.45, z], [x + Math.cos(i * 2.094) * 0.42, 0, z + Math.sin(i * 2.094) * 0.42]);
      }
    }
    const trusses = Array.isArray(stage.trusses) ? stage.trusses : [];
    for (const t of trusses) this.fxGroup.add(this.makeTruss(t, stage));
    if (trusses.length) return;
    // no trusses drawn yet: hint at pipes over hung fixtures at the same height and depth
    const rows = new Map();
    for (const fx of fixtures) {
      if (!fx.stage || mountOf(fx.stage, stage) !== 'hang') continue;
      const p = fixturePos(fx, stage);
      const k = `${Math.round(p[1] * 4)}|${Math.round(p[2] * 4)}`;
      const r = rows.get(k) || { y: p[1], z: p[2], x0: p[0], x1: p[0] };
      r.x0 = Math.min(r.x0, p[0]); r.x1 = Math.max(r.x1, p[0]);
      rows.set(k, r);
    }
    for (const r of rows.values()) {
      const len = r.x1 - r.x0 + 1.2;
      const pipe = new T.Mesh(new T.CylinderGeometry(0.045, 0.045, len, 10), this.trussMat);
      pipe.rotation.z = Math.PI / 2; pipe.position.set((r.x0 + r.x1) / 2, r.y + 0.28, r.z);
      pipe.userData.dispose = true;
      this.fxGroup.add(pipe);
    }
  }

  // A truss piece as tubes: chords plus zig-zag lacing, like real aluminium truss.
  makeTruss(t, stage) {
    const g = new T.Group();
    const mat = this.trussMat;
    const tube = (a, b, r) => {
      const A = new T.Vector3(...a), B = new T.Vector3(...b);
      const len = A.distanceTo(B); if (len < 1e-4) return;
      const m = new T.Mesh(new T.CylinderGeometry(r, r, len, 8), mat);
      m.position.copy(A).add(B).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(UP, B.clone().sub(A).normalize());
      m.userData.dispose = true;
      g.add(m);
    };
    // chords of a lattice running from a to b, laid out in the plane across it
    const lattice = (a, b, offs, chordR, laceR, step) => {
      const A = new T.Vector3(...a), B = new T.Vector3(...b);
      const L = A.distanceTo(B); const n = Math.max(1, Math.round(L / step));
      const pt = (o, f) => [A.x + (B.x - A.x) * f + o[0], A.y + (B.y - A.y) * f + o[1], A.z + (B.z - A.z) * f + o[2]];
      for (const o of offs) tube(pt(o, 0), pt(o, 1), chordR);
      for (let i = 0; i < offs.length; i++) {
        const o1 = offs[i], o2 = offs[(i + 1) % offs.length];
        if (offs.length === 2 && i === 1) break;
        for (let k = 0; k < n; k++) tube(pt(o1, k / n), pt(o2, (k + 1) / n), laceR);
      }
    };
    const s = t.size || 0.3, h = s / 2;
    if (t.type === 'circle') {
      const c = trussCentre(t, stage), R = (t.len || 4) / 2, N = 32;
      const pts = (dy, dr) => Array.from({ length: N + 1 }, (_, i) => { const a = (i / N) * Math.PI * 2; return [c[0] + Math.cos(a) * (R + dr), c[1] + dy, c[2] + Math.sin(a) * (R + dr)]; });
      const rings = [pts(h, -h), pts(h, h), pts(-h, -h), pts(-h, h)];
      for (const r of rings) for (let i = 0; i < N; i++) tube(r[i], r[i + 1], 0.025);
      for (let i = 0; i < N; i++) { tube(rings[0][i], rings[3][i + 1], 0.012); tube(rings[1][i], rings[2][i + 1], 0.012); tube(rings[0][i], rings[1][i], 0.012); tube(rings[2][i], rings[3][i], 0.012); }
      return g;
    }
    const [a, b] = trussEnds(t, stage);
    if (t.type === 'pipe') { tube(a, b, Math.max(0.02, s / 2)); return g; }
    if (t.type === 'tower') {
      const sq = [[-h, 0, -h], [h, 0, -h], [h, 0, h], [-h, 0, h]];
      lattice(a, b, sq, 0.025, 0.012, s * 1.6);
      const base = new T.Mesh(new T.BoxGeometry(s * 3, 0.04, s * 3), this.bodyMat);
      base.position.set(a[0], 0.02, a[2]); base.userData.dispose = true; g.add(base);
      return g;
    }
    // horizontal box or triangle truss: offsets across the run (perpendicular in the floor plane + vertical)
    const dir = new T.Vector3(b[0] - a[0], 0, b[2] - a[2]).normalize();
    const side = new T.Vector3(-dir.z, 0, dir.x);
    const off = (u, v) => [side.x * u, v, side.z * u];
    const offs = t.type === 'tri' ? [off(-h, h * 0.8), off(h, h * 0.8), off(0, -h)] : [off(-h, h), off(h, h), off(h, -h), off(-h, -h)];
    lattice(a, b, offs, 0.025, 0.012, s * 1.6);
    return g;
  }

  makeFixture(fx, labels) {
    const shape = drawnShape(fx);
    const root = new T.Group();
    const head = new T.Group(); root.add(head); // oriented so -Y is the beam direction
    const geos = [];
    const mesh = (geo, mat) => { geos.push(geo); const m = new T.Mesh(geo, mat); m.userData.fx = fx; return m; };
    const sections = sectionCount(fx);
    const face = fx.layout && sections ? geometry(fx.layout, sections) : null;
    const size = face && (shape === 'pixel' || shape === 'bar') ? panelSize(face) : 0.3;
    const lensMat = new T.MeshBasicMaterial(sections ? { vertexColors: true, side: T.DoubleSide } : { color: 0x222222 });
    let lens;
    if (face) {
      const flat = !isMoverType(shape) && shape !== 'spot' && shape !== 'gobo' && shape !== 'beam' && shape !== 'par';
      const deep = flat ? 0.12 : 0.28;
      head.add(mesh(face.round ? new T.CylinderGeometry(size / 2 + 0.02, (size / 2 + 0.02) * (flat ? 1 : 0.95), deep, 28) : new T.BoxGeometry(face.w * size + 0.04, deep, face.h * size + 0.04), this.bodyMat));
      lens = mesh(faceGeometry(face, size), lensMat); lens.position.y = -deep / 2 - 0.004;
    } else if (shape === 'bar' || shape === 'pixel') {
      head.add(mesh(new T.BoxGeometry(1.0, 0.12, 0.12), this.bodyMat));
      lens = mesh(sections ? sectionLensGeometry(sections) : new T.BoxGeometry(STRIP, 0.02, 0.07), lensMat); lens.position.y = -0.065;
    } else if (shape === 'blinder') {
      head.add(mesh(new T.BoxGeometry(0.45, 0.18, 0.45), this.bodyMat));
      lens = mesh(new T.BoxGeometry(0.38, 0.02, 0.38), lensMat); lens.position.y = -0.1;
    } else if (shape === 'strobe' || shape === 'laser' || shape === 'hazer' || shape === 'fan') {
      const [bw, bh, bd, lw, ld] = { strobe: [0.5, 0.16, 0.2, 0.44, 0.08], laser: [0.24, 0.16, 0.3, 0.05, 0.05], hazer: [0.45, 0.26, 0.3, 0.08, 0.08], fan: [0.45, 0.1, 0.45, 0.36, 0.36] }[shape];
      head.add(mesh(new T.BoxGeometry(bw, bh, bd), this.bodyMat));
      lens = mesh(new T.BoxGeometry(lw, 0.02, ld), lensMat); lens.position.y = -bh / 2 - 0.01;
    } else if (shape === 'flower') {
      head.add(mesh(new T.CylinderGeometry(0.12, 0.12, 0.1, 18), this.bodyMat));
      lens = mesh(new T.SphereGeometry(0.17, 18, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), lensMat); lens.position.y = -0.05;
    } else {
      const long = shape === 'spot' || shape === 'gobo';
      const r = long ? 0.1 : shape === 'beam' ? 0.09 : isMoverType(shape) ? 0.13 : 0.14, h = long ? 0.42 : 0.32;
      const body = mesh(new T.CylinderGeometry(r, r * 0.9, h, 18), this.bodyMat);
      head.add(body);
      lens = mesh(new T.CylinderGeometry(r * 0.85, r * 0.85, 0.02, 18), lensMat); lens.position.y = -h / 2 - 0.005;
    }
    head.add(lens);
    let base = null, yoke = null;
    if (isMoverType(shape) && shape !== 'scanner') {
      base = mesh(new T.BoxGeometry(0.4, 0.14, 0.3), this.bodyMat); root.add(base);
      yoke = new T.Group();
      for (const sx of [-1, 1]) { const arm = mesh(new T.BoxGeometry(0.04, 0.28, 0.12), this.bodyMat); arm.position.set(sx * 0.17, 0, 0); yoke.add(arm); }
      root.add(yoke);
    }
    // haze cone
    const beamGeo = new T.CylinderGeometry(0.05, 1, 1, 28, 1, true); beamGeo.translate(0, -0.5, 0); geos.push(beamGeo);
    const beamMat = new T.ShaderMaterial({ vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG, uniforms: { uColor: { value: new T.Color(1, 1, 1) }, uI: { value: 0 }, uHaze: { value: 0.5 }, uSoft: { value: 1.4 }, uGain: { value: 1 } },
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide });
    const beam = new T.Mesh(beamGeo, beamMat); beam.renderOrder = 2; root.add(beam);
    const glow = new T.Sprite(new T.SpriteMaterial({ map: this.glowTex, blending: T.AdditiveBlending, depthWrite: false, transparent: true }));
    glow.scale.set(0.9, 0.9, 1); glow.renderOrder = 3; root.add(glow);
    // painted pool where the beam lands (for fixtures without a real spotlight)
    const poolGeo = new T.PlaneGeometry(1, 1); geos.push(poolGeo);
    const pool = new T.Mesh(poolGeo, new T.MeshBasicMaterial({ map: this.poolTex, blending: T.AdditiveBlending, depthWrite: false, transparent: true }));
    pool.renderOrder = 1; root.add(pool);
    const sec = sections && shape === 'pixel' ? this.makeSections(sections, root, geos, face, size) : null;
    // laser lines / derby rays, and puffs of haze, for the types that have them
    let rays = null, puffs = null;
    const kind = typeOf(shape).kind;
    if (kind === 'laser' || kind === 'flower') {
      rays = Array.from({ length: MAX_RAYS }, () => {
        const rg = new T.BufferGeometry(); geos.push(rg);
        rg.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(6), 3));
        rg.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(6), 3));
        const ln = new T.Line(rg, new T.LineBasicMaterial({ vertexColors: true, blending: T.AdditiveBlending, transparent: true, depthWrite: false }));
        ln.renderOrder = 2; ln.frustumCulled = false; root.add(ln); return ln;
      });
    }
    if (kind === 'haze') {
      puffs = Array.from({ length: 6 }, () => {
        const sp = new T.Sprite(new T.SpriteMaterial({ map: this.glowTex, blending: T.AdditiveBlending, depthWrite: false, transparent: true }));
        sp.renderOrder = 2; root.add(sp); return sp;
      });
    }
    // target ring for movers
    let ring = null, line = null;
    if (isMover(fx)) {
      const rg = new T.RingGeometry(0.2, 0.27, 40); geos.push(rg);
      ring = new T.Mesh(rg, new T.MeshBasicMaterial({ color: 0xd2d7e1, transparent: true, opacity: 0.9, depthTest: false, side: T.DoubleSide }));
      ring.renderOrder = 5; root.add(ring);
      // a bigger invisible disc so the ring is easy to grab
      const hg = new T.RingGeometry(0, 0.45, 24); geos.push(hg);
      const grab = new T.Mesh(hg, new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide }));
      grab.userData.fx = fx; grab.userData.ring = true; ring.add(grab);
      const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(6), 3)); geos.push(lg);
      line = new T.Line(lg, new T.LineBasicMaterial({ color: 0xd2d7e1, transparent: true, opacity: 0.3, depthWrite: false }));
      root.add(line);
    }
    let label = null;
    if (labels) { label = labelSprite(fx.name); root.add(label); }
    const pickables = [];
    root.traverse((o) => { if (o.userData.fx && o.isMesh) pickables.push(o); });
    return {
      fx, root, head, base, yoke, lens, lensMat, beam, beamMat, glow, pool, ring, line, label, pickables, rays, puffs, sec, size, faced: !!face,
      dispose() { geos.forEach((g) => g.dispose()); rays?.forEach((r) => r.material.dispose()); puffs?.forEach((p) => p.material.dispose()); sec?.mats.forEach((m) => m.dispose()); lensMat.dispose(); beamMat.dispose(); glow.material.dispose(); pool.material.dispose(); ring?.material.dispose(); ring?.children[0]?.material.dispose(); line?.material.dispose(); if (label) { label.material.map.dispose(); label.material.dispose(); } },
    };
  }

  // The beams, glows and patches of light of a bar whose sections each have their own colour.
  makeSections(n, root, geos, face, size) {
    const add = (geo, mat, order) => { geos.push(geo); const m = new T.Mesh(geo, mat); m.renderOrder = order; m.frustumCulled = false; m.visible = false; root.add(m); return m; };
    const see = { transparent: true, depthWrite: false, blending: T.AdditiveBlending };
    const spots = face ? patches(face, MAX_SECTION_BEAMS).map((p) => [p.x * size, -p.y * size]) : rowSpots(Math.min(n, MAX_SECTION_BEAMS));
    const beam = add(sectionBeamGeometry(spots), new T.ShaderMaterial({ ...see, vertexShader: SECTION_BEAM_VERT, fragmentShader: SECTION_BEAM_FRAG, side: T.DoubleSide,
      uniforms: { uRad: { value: 1 }, uLen: { value: 1 }, uHaze: { value: 0.5 }, uSoft: { value: 1.4 }, uGain: { value: 1 } } }), 2);
    const glow = add(sectionGlowGeometry(spots), new T.ShaderMaterial({ ...see, vertexShader: SECTION_GLOW_VERT, fragmentShader: SECTION_GLOW_FRAG, uniforms: { uSize: { value: Math.max(0.12, Math.min(0.3, (STRIP / spots.length) * 1.2)) } } }), 3);
    const pools = Array.from({ length: face ? patches(face, MAX_SECTION_POOLS).length : Math.min(n, MAX_SECTION_POOLS) }, () => add(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ ...see, map: this.poolTex }), 1));
    return { beam, glow, pools, mats: [beam.material, glow.material, ...pools.map((p) => p.material)] };
  }

  // Colour a sectioned bar's strip, beams and glows, and list the light its sections throw on the set.
  drawSections(it, L, face, P, dir, half, len, lk, haze, stage) {
    const { beam, glow, pools } = it.sec;
    const all = sectionLights(L);
    const beams = face ? facePatches(face, MAX_SECTION_BEAMS) : sectionGroups(all, MAX_SECTION_BEAMS);
    const out = (s) => s.rgb.map((v) => (v / 255) * s.I);
    if (!face) paintSections(it.lens.geometry, 'color', all, (s) => out(s).map((v) => 0.08 + v * 0.92));
    const on = beams.some((s) => s.I > 0.01);
    const narrow = half * 0.55; // each section's own beam, as in 2D
    beam.visible = on && haze > 0; glow.visible = on;
    for (const p of pools) p.visible = false;
    if (!on) return [];
    const bright = Math.min(0.6, 1.8 / beams.length); // neighbours overlap and add up, so each is dimmer the more there are
    for (const m of [beam, glow]) { m.position.copy(P).addScaledVector(dir, 0.08); m.quaternion.copy(it.head.quaternion); }
    paintSections(beam.geometry, 'aColor', beams, (s) => out(s).map((v) => v * bright));
    paintSections(glow.geometry, 'aColor', beams, out);
    const u = beam.material.uniforms;
    u.uRad.value = Math.max(0.05, len * Math.tan(narrow)); u.uLen.value = len;
    u.uHaze.value = haze; u.uSoft.value = lk.soft; u.uGain.value = lk.gain;
    // the set gets a few patches of light, sharing out what one single-colour bar throws
    const along = X_AXIS.clone().applyQuaternion(it.head.quaternion);
    const up = Z_AXIS.clone().applyQuaternion(it.head.quaternion);
    const lit = [];
    (face ? facePatches(face, MAX_SECTION_POOLS) : sectionGroups(all, MAX_SECTION_POOLS)).forEach((s, i, list) => {
      if (s.I <= 0.01) return;
      const from = face ? P.clone().addScaledVector(along, s.x * it.size).addScaledVector(up, -s.y * it.size) : P.clone().addScaledVector(along, s.o * STRIP);
      const hit = beamHit([from.x, from.y, from.z], [dir.x, dir.y, dir.z], stage);
      const l = Math.min(hit.length, 40);
      const col = new T.Color(s.rgb[0] / 255, s.rgb[1] / 255, s.rgb[2] / 255);
      const I = s.I * Math.min(1, 2 / list.length);
      const E = new T.Vector3(...hit.point), rad = Math.max(0.05, l * Math.tan(narrow));
      this.placePool(pools[i], E, hit.surface, dir, rad, col, I * 0.8);
      lit.push({ it, pool: pools[i], section: true, I, col, P: from, E, half: narrow, rad, dir: [dir.x, dir.y, dir.z], surface: hit.surface, air: hit.surface === 'air', kind: 'pixel', pen: lk.pen, ang: lk.ang });
    });
    return lit;
  }

  // Lay a painted pool of light where a beam lands, stretched along the throw.
  placePool(pool, E, surface, dir, rad, col, bright) {
    const normal = surface === 'wall' ? new T.Vector3(0, 0, 1) : UP;
    pool.position.copy(E).addScaledVector(normal, 0.01);
    pool.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), normal);
    const cosI = Math.max(0.25, Math.abs(dir.dot(normal)));
    pool.scale.set(rad * 2.6, (rad * 2.6) / cosI, 1);
    if (normal === UP) pool.rotateZ(-Math.atan2(dir.x, dir.z));
    pool.material.color.copy(col).multiplyScalar(bright);
  }

  // ---------------------------------------------------------------- frame
  draw(fixtures, frame, stage = DEFAULT_STAGE) {
    this.fixtures = fixtures;
    this.stage = stage;
    if (this.failed) return;
    if (!this.renderer && !this.init()) return;
    if (!this.cam) this.cam = this.defaultCam();
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    if (!W || !H) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (this._w !== W || this._h !== H || this._dpr !== dpr) { this.renderer.setPixelRatio(dpr); this.renderer.setSize(W, H, false); this.camera.aspect = W / H; this.camera.updateProjectionMatrix(); this._w = W; this._h = H; this._dpr = dpr; }
    this.buildSet(stage);
    this.buildFixtures(fixtures, stage);
    this.ambient.intensity = 0.18 + Math.max(0, Math.min(1, stage.ambient ?? 0.05)) * 5;
    const haze = stage.haze ?? 0.5;
    const lit = [];
    this.aimInfo = new Map();
    for (const fx of fixtures) {
      const it = this.items.get(fx.id);
      if (!it || !fx.stage) continue;
      let L = fixtureLight(fx, frame);
      const face = it.faced ? faceOf(fx, L) : null;
      if (face) {
        paintSections(it.lens.geometry, 'color', face.g.dots, (d) => { const s = face.lights[d.sec]; return s.rgb.map((v) => 0.08 + (v / 255) * s.I * 0.92); });
        if (!it.sec) L = { ...L, intensity: L.intensity * faceShare(face) };
      }
      const mover = L.pan !== null || L.tilt !== null;
      const pos = fixturePos(fx, stage);
      const d = beamDir(fx, stage, mover ? { pan: L.pan, tilt: L.tilt } : null);
      const hit = beamHit(pos, d, stage);
      const dir = new T.Vector3(...d);
      const P = new T.Vector3(...pos);
      it.root.position.set(0, 0, 0);
      it.head.position.copy(P);
      it.head.quaternion.setFromUnitVectors(DOWN, dir);
      if (it.sec || it.faced) levelBar(it.head.quaternion, dir);
      const hang = mountOf(fx.stage, stage) === 'hang';
      if (it.base) {
        it.base.position.set(P.x, P.y + (hang ? 0.3 : -0.3), P.z);
        it.yoke.position.set(P.x, P.y + (hang ? 0.12 : -0.12), P.z);
        it.yoke.rotation.y = Math.atan2(d[0], d[2]);
      }
      const sel = fx.id === this.selectedId || this.selected.has(fx.id);
      it.head.children.forEach((m) => { if (m !== it.lens) m.material = sel ? this.selMat : this.bodyMat; });
      if (it.base) { it.base.material = sel ? this.selMat : this.bodyMat; }
      const I = L.intensity;
      const col = new T.Color(L.rgb[0] / 255, L.rgb[1] / 255, L.rgb[2] / 255);
      if (!it.sec && !it.faced) it.lensMat.color.setRGB(0.08 + col.r * I * 0.92, 0.08 + col.g * I * 0.92, 0.09 + col.b * I * 0.91);
      const half = beamHalfAngle(fx);
      const len = Math.min(hit.length, 40);
      const rad = Math.max(0.05, len * Math.tan(half));
      const kind = lookKind(drawnShape(fx), L);
      const lk = LOOK3D[kind] || LOOK3D.wash;
      const cone = lk.soft != null;
      it.beam.visible = !it.sec && I > 0.01 && cone && (haze > 0 || !!lk.minHaze);
      it.beam.position.copy(P).addScaledVector(dir, 0.16);
      it.beam.quaternion.setFromUnitVectors(DOWN, dir);
      it.beam.scale.set(rad, len, rad);
      it.beamMat.uniforms.uColor.value.copy(col);
      it.beamMat.uniforms.uI.value = I;
      it.beamMat.uniforms.uHaze.value = Math.max(haze, lk.minHaze || 0);
      it.beamMat.uniforms.uSoft.value = lk.soft ?? 1.4;
      it.beamMat.uniforms.uGain.value = lk.gain ?? 1;
      it.glow.visible = !it.sec && I > 0.01 && kind !== 'haze' && kind !== 'none';
      this.drawRays(it, kind, lk, L, I, P, dir, pos, stage, haze);
      this.drawPuffs(it, I, P, dir);
      it.glow.position.copy(P).addScaledVector(dir, 0.2);
      it.glow.material.color.copy(col).multiplyScalar(I);
      const E = new T.Vector3(...hit.point);
      const normal = hit.surface === 'wall' ? new T.Vector3(0, 0, 1) : UP;
      it.pool.visible = false;
      this.placePool(it.pool, E, hit.surface, dir, rad, col, I * (lk.gobo ? 1.3 : 0.8));
      it.pool.material.map = lk.gobo ? this.goboTex(L.gobo || 1) : this.poolTex;
      if (lk.gobo) it.pool.rotateZ((performance.now() / 1000) * (L.goboSpin || 0));
      if (lk.gobo && I > 0.01 && hit.surface !== 'air') it.pool.visible = true;
      if (it.sec) lit.push(...this.drawSections(it, L, face, P, dir, half, len, lk, haze, stage));
      else if (I > 0.01 && cone) lit.push({ it, pool: it.pool, I, col, P, E, half, rad, dir: d, surface: hit.surface, air: hit.surface === 'air', kind, pen: lk.pen, ang: lk.ang, noSpot: !!lk.gobo });
      if (it.ring) {
        const onSurface = hit.surface !== 'air';
        it.ring.visible = true;
        it.ring.position.copy(E).addScaledVector(normal, 0.02);
        it.ring.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), onSurface ? normal : dir.clone().negate());
        const active = this.readout === fx.id || sel;
        it.ring.material.color.set(active ? 0xd4a800 : I > 0.01 ? col : 0xd2d7e1);
        const sc = active ? 1.3 : 1;
        it.ring.scale.set(sc, sc, sc);
        const a = it.line.geometry.attributes.position;
        a.setXYZ(0, P.x, P.y, P.z); a.setXYZ(1, E.x, E.y, E.z); a.needsUpdate = true;
        it.line.visible = I <= 0.01;
        this.aimInfo.set(fx.id, { fx, L, E });
      }
      if (it.label) it.label.position.set(P.x, P.y + (hang ? 0.62 : -0.45), P.z);
    }
    this.paintWall(stage, lit);
    // real spotlights for the brightest beams, painted pools for the rest. A bar's sections come
    // after the single-colour lights, so a few bars can't take every spotlight from the rig.
    const spotted = lit.filter((l) => !l.noSpot).sort((a, b) => !!a.section - !!b.section || b.I - a.I);
    this.spots.forEach((s, i) => {
      const l = spotted[i];
      if (!l) { s.intensity = 0; return; }
      s.position.copy(l.P); s.target.position.copy(l.E); s.target.updateMatrixWorld();
      s.angle = Math.min(1.45, l.half * (l.ang || 1.45)); s.penumbra = l.pen ?? 0.9;
      const dist = Math.max(1, l.P.distanceTo(l.E));
      s.color.copy(l.col); s.intensity = l.I * LIGHT_GAIN * 2.2 * Math.pow(dist, 1.3) / 4;
    });
    for (let i = MAX_SPOTS; i < spotted.length; i++) spotted[i].pool.visible = !spotted[i].air;
    this.applyCam();
    this.renderer.render(this.scene, this.camera);
    this.drawReadout();
  }

  // A gobo's pattern as a texture for the pool where it lands.
  goboTex(idx) {
    let t = this.goboTexs.get(idx);
    if (t) return t;
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.filter = 'blur(1px)';
    drawGobo(g, idx, 64, 64, 60, 1, 0, '#ffffff');
    t = new T.CanvasTexture(c);
    this.goboTexs.set(idx, t);
    return t;
  }

  // Laser lines and derby rays: fanned around the aim, each to where it lands.
  drawRays(it, kind, lk, L, I, P, dir, pos, stage, haze) {
    if (!it.rays) return;
    const n = lk.rays || 0;
    const on = I > 0.01 && n > 0;
    it.rays.forEach((r, i) => { r.visible = on && i < n; });
    if (!on) return;
    const t = performance.now() / 1000;
    let u = new T.Vector3().crossVectors(dir, UP);
    if (u.lengthSq() < 1e-4) u = new T.Vector3(1, 0, 0);
    u.normalize();
    const v = new T.Vector3().crossVectors(u, dir).normalize();
    const angles = rayAngles(kind, n, Math.min(1.2, beamHalfAngle(it.fx)), t, (it.fx.address || 0) * 0.37);
    const pal = kind === 'laser' ? LASER_COLOURS : DERBY_COLOURS;
    const k = I * (kind === 'laser' ? 0.5 + 0.5 * haze : 0.3 + 0.6 * haze);
    for (let i = 0; i < n; i++) {
      const pa = it.rays[i].geometry.attributes.position, ca = it.rays[i].geometry.attributes.color;
      const axis = kind === 'laser' ? v : u.clone().multiplyScalar(Math.cos(i * 2.4 + t * 0.5)).addScaledVector(v, Math.sin(i * 2.4 + t * 0.5));
      const rd = dir.clone().applyAxisAngle(axis, angles[i]);
      const h = beamHit(pos, [rd.x, rd.y, rd.z], stage);
      const len = Math.min(h.length, 40);
      pa.setXYZ(0, P.x, P.y, P.z);
      pa.setXYZ(1, P.x + rd.x * len, P.y + rd.y * len, P.z + rd.z * len);
      const c = L.plain ? pal[i % pal.length] : L.rgb;
      ca.setXYZ(0, (c[0] / 255) * k, (c[1] / 255) * k, (c[2] / 255) * k);
      ca.setXYZ(1, (c[0] / 255) * k * 0.6, (c[1] / 255) * k * 0.6, (c[2] / 255) * k * 0.6);
      pa.needsUpdate = true; ca.needsUpdate = true;
    }
  }

  // Hazers: puffs of haze drifting out of the nozzle.
  drawPuffs(it, I, P, dir) {
    if (!it.puffs) return;
    const t = performance.now() / 1000;
    it.puffs.forEach((sp, k) => {
      sp.visible = I > 0.01;
      if (!sp.visible) return;
      const p = (t * 0.22 + k / 6) % 1;
      sp.position.copy(P).addScaledVector(dir, 0.3 + p * 2.6);
      sp.position.y += Math.sin(t * 0.7 + k * 1.9) * 0.3 * p;
      const sc = 0.6 + p * 2.8; sp.scale.set(sc, sc, 1);
      sp.material.color.setRGB(0.85, 0.86, 0.9).multiplyScalar(0.3 * I * Math.min(1, p * 5) * (1 - p));
    });
  }

  // Paint a light map unblurred on a layer with a margin, then blur it once onto the map. Much
  // cheaper than blurring every shape, and the margin keeps light from just outside the edges.
  softLayer(canvas, blur) {
    const pad = blur * 3, w = canvas.width + pad * 2, h = canvas.height + pad * 2;
    const c = this._soft || (this._soft = document.createElement('canvas'));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    g.setTransform(1, 0, 0, 1, pad, pad);
    return { g, finish: () => {
      const out = canvas.getContext('2d');
      out.filter = `blur(${blur}px)`;
      out.drawImage(c, -pad, -pad);
      out.filter = 'none';
    } };
  }

  // The backdrop's light map: each lit fixture's beam spills a soft glow on the wall behind
  // it (less the further downstage it hangs), and pools on the floor bounce light up the
  // bottom of the wall. Blurred, and added together, so overlapping colours mix.
  paintWall(stage, lit) {
    const c = this.wallLmCanvas; if (!c) return;
    const soft = this.softLayer(c, Math.round(c.width / 40));
    const g = soft.g;
    const W = c.width, H = c.height, S = stageSize(stage);
    if (stage.realistic !== false) {
      const B = this.wallFrame || { x: -S.w / 2, w: S.w, y: 0, h: S.h };
      const X = (x) => ((x - B.x) / B.w) * W, Y = (y) => (1 - (y - B.y) / B.h) * H, R = (m) => (m / B.w) * W;
      for (const l of lit) {
        const rgb = `${Math.round(l.col.r * 255)},${Math.round(l.col.g * 255)},${Math.round(l.col.b * 255)}`;
        const c0 = (a) => `rgba(${rgb},${Math.max(0, Math.min(1, a))})`;
        const P = l.P, E = l.E;
        const far = 1 / (1 + Math.max(0, (P.z + Math.max(0, E.z)) / 2) * 0.28); // light far downstage barely reaches the wall
        const I = l.I * far;
        // the beam's shape, seen on the wall behind it
        const x0 = X(P.x), y0 = Y(P.y), x1 = X(E.x), y1 = Y(Math.max(0, E.y));
        const len = Math.hypot(x1 - x0, y1 - y0) || 1;
        const nx = -(y1 - y0) / len, ny = (x1 - x0) / len;
        const hw = Math.max(R(0.25), R(l.rad) * 1.2);
        const cone = g.createLinearGradient(x0, y0, x1, y1);
        cone.addColorStop(0, c0(0.55 * I)); cone.addColorStop(1, c0(0.3 * I));
        g.fillStyle = cone;
        g.beginPath();
        g.moveTo(x0 + nx * R(0.15), y0 + ny * R(0.15)); g.lineTo(x0 - nx * R(0.15), y0 - ny * R(0.15));
        g.lineTo(x1 - nx * hw, y1 - ny * hw); g.lineTo(x1 + nx * hw, y1 + ny * hw); g.closePath(); g.fill();
        // soft wash around it
        const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, wr = Math.max(hw * 1.8, len * 0.6);
        const wash = g.createRadialGradient(mx, my, 0, mx, my, wr);
        wash.addColorStop(0, c0((l.kind === 'beam' ? 0.1 : l.kind === 'spot' || l.kind === 'gobo' ? 0.2 : 0.4) * I)); wash.addColorStop(1, c0(0));
        g.fillStyle = wash; g.beginPath(); g.arc(mx, my, wr, 0, Math.PI * 2); g.fill();
        // glow around the lens
        const gr = R(1.3);
        const lg = g.createRadialGradient(x0, y0, 0, x0, y0, gr);
        lg.addColorStop(0, c0(0.45 * I)); lg.addColorStop(1, c0(0));
        g.fillStyle = lg; g.beginPath(); g.arc(x0, y0, gr, 0, Math.PI * 2); g.fill();
        // bounce off the floor pool up the bottom of the wall
        if (l.surface === 'floor') {
          const bI = l.I / (1 + E.z * 0.35);
          const br = Math.max(R(2.2), R(l.rad) * 3.2);
          const bx = X(E.x);
          const b = g.createRadialGradient(bx, Y(0), 0, bx, Y(0), br);
          b.addColorStop(0, c0(0.6 * bI)); b.addColorStop(1, c0(0));
          g.fillStyle = b; g.beginPath(); g.arc(bx, Y(0), br, 0, Math.PI * 2); g.fill();
        }
        // a beam that hits the wall: a bright, soft-edged spot
        if (l.surface === 'wall') {
          const sr = Math.max(R(0.4), R(l.rad) * 1.3);
          const sp = g.createRadialGradient(x1, y1, 0, x1, y1, sr);
          sp.addColorStop(0, c0(0.9 * l.I)); sp.addColorStop(0.6, c0(0.5 * l.I)); sp.addColorStop(1, c0(0));
          g.fillStyle = sp; g.beginPath(); g.arc(x1, y1, sr, 0, Math.PI * 2); g.fill();
        }
      }
    }
    soft.finish();
    this.wallLm.needsUpdate = true;
    // the floor: a wide, soft glow around every pool, so pools blend into each other
    const f = this.floorLmCanvas; if (!f) return;
    const FW = f.width, FH = f.height;
    const softF = this.softLayer(f, Math.round(FW / 48));
    const fg = softF.g;
    if (stage.realistic !== false) {
      // plane UVs: x across, v = 0 at the front edge (rotated plane), so canvas top = back wall
      const FX = (x) => (x / S.w + 0.5) * FW, FZ = (z) => (z / S.d) * FH, FR = (m) => (m / S.w) * FW;
      for (const l of lit) {
        if (l.surface !== 'floor') continue;
        const rgb = `${Math.round(l.col.r * 255)},${Math.round(l.col.g * 255)},${Math.round(l.col.b * 255)}`;
        const x = FX(l.E.x), z = FZ(l.E.z), r = Math.max(FR(1.2), FR(l.rad) * 2.6);
        const gr = fg.createRadialGradient(x, z, 0, x, z, r);
        gr.addColorStop(0, `rgba(${rgb},${Math.min(1, 0.5 * l.I)})`); gr.addColorStop(0.5, `rgba(${rgb},${Math.min(1, 0.22 * l.I)})`); gr.addColorStop(1, `rgba(${rgb},0)`);
        fg.fillStyle = gr; fg.beginPath(); fg.arc(x, z, r, 0, Math.PI * 2); fg.fill();
      }
    }
    softF.finish();
    this.floorLm.needsUpdate = true;
  }

  drawReadout() {
    const id = this.aimDrag ? this.aimDrag.fx.id : this.readout || this.selectedId;
    const info = id && this.aimInfo && this.aimInfo.get(id);
    let el = this.readoutEl;
    if (!info) { if (el) el.style.display = 'none'; return; }
    if (!el) {
      el = this.readoutEl = document.createElement('div');
      el.className = 'aim-readout';
      this.canvas.parentElement.appendChild(el);
    }
    const v = info.E.clone().project(this.camera);
    const x = (v.x * 0.5 + 0.5) * this._w, y = (-v.y * 0.5 + 0.5) * this._h;
    const d = panTiltDegrees(info.fx, info.L);
    el.textContent = `${info.fx.name}: pan ${d.pan ?? '–'}°, tilt ${d.tilt ?? '–'}°`;
    el.style.display = '';
    el.style.left = `${Math.max(4, Math.min(this._w - 160, x - 70))}px`;
    el.style.top = `${Math.max(4, y - 34)}px`;
  }

  // ---------------------------------------------------------------- pointer
  ndc(e) {
    const r = this.canvas.getBoundingClientRect();
    return new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }
  ray(e) { const rc = new T.Raycaster(); rc.setFromCamera(this.ndc(e), this.camera); return rc; }

  pick(e) {
    if (!this.camera) return null;
    const rc = this.ray(e);
    const objs = [];
    for (const it of this.items.values()) objs.push(...it.pickables);
    const hits = rc.intersectObjects(objs, false).filter((h) => h.object.visible);
    if (!hits.length) return null;
    const ringHit = hits.find((h) => h.object.userData.ring);
    const h = ringHit || hits[0];
    return { fx: h.object.userData.fx, ring: !!h.object.userData.ring };
  }

  // The light a click means: the body under the pointer, else the nearest body within a few pixels
  // (they are small from the audience), else a mover by its target ring.
  lightAt(e) {
    const p = this.pick(e);
    if (p && !p.ring) return p.fx;
    if (!this.camera) return null;
    const r = this.canvas.getBoundingClientRect(), v = new T.Vector3();
    let best = null, bd = 14;
    for (const it of this.items.values()) {
      v.copy(it.head.position).project(this.camera);
      if (v.z > 1) continue; // behind the camera
      const d = Math.hypot(r.left + (v.x * 0.5 + 0.5) * r.width - e.clientX, r.top + (0.5 - v.y * 0.5) * r.height - e.clientY);
      if (d < bd) { bd = d; best = it.fx; }
    }
    return best || (p && p.fx);
  }

  // Stage point (metres) under the pointer: the floor or the back wall, whichever it meets first.
  surfacePoint(e) {
    const S = stageSize(this.stage || DEFAULT_STAGE);
    const ray = this.ray(e).ray;
    const out = new T.Vector3();
    const cands = [];
    if (ray.intersectPlane(new T.Plane(UP, 0), out) && out.z >= -0.01) cands.push(out.clone());
    if (ray.intersectPlane(new T.Plane(new T.Vector3(0, 0, 1), 0), out) && out.y >= -0.01) cands.push(out.clone());
    let best = null, bd = Infinity;
    for (const c of cands) {
      const inside = Math.abs(c.x) <= S.w * 0.75 && c.y <= S.h * 1.3 && c.z <= S.d + 10;
      const d = c.distanceTo(ray.origin) + (inside ? 0 : 1000);
      if (d < bd) { bd = d; best = c; }
    }
    if (!best) return null;
    return [Math.max(-S.w * 0.75, Math.min(S.w * 0.75, best.x)), Math.max(0, Math.min(S.h * 1.3, best.y)), Math.max(0, Math.min(S.d + 10, best.z))];
  }

  hover(e) {
    if (this.ptr || this.aimDrag || !this.camera) return;
    const p = this.pick(e);
    if (this.onPick && !(p && p.ring) && this.lightAt(e)) { this.canvas.style.cursor = 'pointer'; return; }
    const aimable = p && this.onAim && this.aimInfo && this.aimInfo.has(p.fx.id);
    this.canvas.style.cursor = aimable ? 'crosshair' : p && this.editable ? 'grab' : '';
  }

  down(e) {
    if (!this.camera) return;
    e.preventDefault();
    const p = e.button === 0 && !e.shiftKey ? this.pick(e) : null;
    const aimable = !!(p && this.onAim && this.aimInfo && this.aimInfo.has(p.fx.id));
    if (this.onPick && e.button === 0) {
      this.press = { cx: e.clientX, cy: e.clientY, fx: this.lightAt(e), aim: aimable ? p.fx : null, add: addsToPick(e) };
      if (aimable) return;
    } else if (aimable) {
      this.aimDrag = { fx: p.fx };
      this.readout = p.fx.id;
      const t = this.surfacePoint(e);
      this.onAim(p.fx, t, 'start');
      return;
    }
    if (p && (this.editable || this.onSelect)) {
      if (this.editable && (e.metaKey || e.ctrlKey)) {
        this.addPick(p.fx);
      } else { if (!this.editable || !this.selected.has(p.fx.id)) this.selected = new Set([p.fx.id]); this.selectedId = p.fx.id; this.onSelect && this.onSelect(this.selectedId, [...this.selected]); }
      if (this.editable) {
        // every picked light moves with the one that's dragged, as in 2D
        const at = (fx) => ({ fx, start: { ...fx.stage }, pos: fixturePos(fx, this.stage) });
        const lead = at(p.fx), pos = lead.pos;
        const rest = this.selected.has(p.fx.id) ? (this.fixtures || []).filter((f) => f !== p.fx && f.stage && this.selected.has(f.id)).map(at) : [];
        // Alt-drag raises or lowers it (down to the floor); a plain drag slides it across the stage
        this.fxDrag = { fx: p.fx, list: [lead, ...rest], y: pos[1], pos, lift: e.altKey, moved: false };
      }
      return;
    }
    // Shift-click on a light adds it to the ones picked (Shift-drag still pans); a click on nothing lets go of them all, as in 2D
    this.clickPress = this.editable && e.button === 0 ? { cx: e.clientX, cy: e.clientY, add: e.shiftKey, fx: e.shiftKey ? this.pick(e)?.fx : null } : null;
    this.ptr = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey, cam: JSON.parse(JSON.stringify(this.cam)) };
  }

  // Put a light with the ones already picked, or take it out.
  addPick(fx) {
    const ids = new Set(this.selected); if (!ids.delete(fx.id)) ids.add(fx.id);
    this.selected = ids; this.selectedId = ids.has(fx.id) ? fx.id : [...ids].pop() || null;
    this.onSelect && this.onSelect(this.selectedId, [...ids]);
  }

  move(e) {
    if (this.clickPress && pressMoved(this.clickPress, e)) this.clickPress = null;
    if (this.press) {
      if (!pressMoved(this.press, e)) return;
      const { aim } = this.press;
      this.press = null;
      if (aim) { this.aimDrag = { fx: aim }; this.readout = aim.id; this.onAim(aim, null, 'start'); }
    }
    if (this.aimDrag) { const t = this.surfacePoint(e); if (t) this.onAim(this.aimDrag.fx, t, 'move'); return; }
    if (this.fxDrag) {
      // slide the fixture over the stage at its own height (sets its depth, which the 2D view can't)
      const S = stageSize(this.stage);
      const out = new T.Vector3();
      if (!this.ray(e).ray.intersectPlane(new T.Plane(UP, -this.fxDrag.y), out)) return;
      const fl = this.stage.floor ?? 0.86, unit = (v) => Math.max(0, Math.min(1, v));
      for (const { fx } of this.fxDrag.list) delete fx.stage.truss; // moved off its truss (re-hang it in the 2D view)
      if (this.fxDrag.lift) {
        // a vertical plane through the fixture, facing the camera
        const p0 = new T.Vector3(...this.fxDrag.pos);
        const n = new T.Vector3().subVectors(this.camera.position, p0).setY(0);
        if (n.lengthSq() < 1e-6) n.set(0, 0, 1);
        n.normalize();
        const hit = new T.Vector3();
        if (!this.ray(e).ray.intersectPlane(new T.Plane().setFromNormalAndCoplanarPoint(n, p0), hit)) return;
        const up = Math.max(0, Math.min(S.h, hit.y)) - this.fxDrag.y;
        for (const { fx, pos } of this.fxDrag.list) {
          const s = fx.stage, h = Math.max(0, Math.min(S.h, pos[1] + up)), z = unit(pos[2] / S.d);
          if (h < 0.15) { s.y = fl + z * (1 - fl); delete s.mount; } // on the floor
          else { s.y = Math.max(0.02, fl * (1 - h / S.h)); s.z = z; }
        }
        this.fxDrag.moved = true;
        return;
      }
      if (!this.ray(e).ray.intersectPlane(new T.Plane(UP, -this.fxDrag.y), out)) return;
      const lead = this.fxDrag.list[0];
      const dx = Math.max(0.01, Math.min(0.99, out.x / S.w + 0.5)) - lead.start.x, dz = unit(out.z / S.d) - lead.pos[2] / S.d;
      for (const { fx, start, pos } of this.fxDrag.list) {
        const s = fx.stage, z = unit(pos[2] / S.d + dz);
        s.x = Math.max(0.01, Math.min(0.99, start.x + dx));
        if (s.y > fl + 0.002) s.y = fl + Math.max(0.01, z) * (1 - fl); // standing on the floor: depth lives in its 2D position
        else s.z = z;
      }
      this.fxDrag.moved = true;
      return;
    }
    if (!this.ptr) return;
    const dx = e.clientX - this.ptr.x, dy = e.clientY - this.ptr.y;
    const c0 = this.ptr.cam;
    if (this.ptr.pan) {
      const k = c0.r * 0.0016;
      const right = [Math.cos(c0.theta), 0, -Math.sin(c0.theta)];
      this.cam.t = [c0.t[0] - right[0] * dx * k, Math.max(-2, c0.t[1] + dy * k), c0.t[2] - right[2] * dx * k];
    } else {
      this.cam.theta = c0.theta - dx * 0.006;
      this.cam.phi = Math.max(0.12, Math.min(Math.PI / 2 + 0.25, c0.phi - dy * 0.006));
    }
  }

  up() {
    if (this.clickPress) {
      const { fx, add } = this.clickPress; this.clickPress = null;
      if (fx) { this.ptr = null; this.addPick(fx); return; }
      if (!add && this.selected.size) { this.selected = new Set(); this.selectedId = null; this.onSelect && this.onSelect(null, []); }
    }
    if (this.press) { const { fx, add } = this.press; this.press = null; this.ptr = null; this.onPick(fx, add); return; }
    if (this.aimDrag) { const fx = this.aimDrag.fx; this.aimDrag = null; this.onAim(fx, null, 'end'); return; }
    if (this.fxDrag) {
      const d = this.fxDrag; this.fxDrag = null;
      if (d.moved && this.onMove) this.onMove(d.list.map(({ fx, start }) => ({ fx, start })));
      return;
    }
    if (this.ptr) { this.ptr = null; this.saveCam(); }
  }
}
