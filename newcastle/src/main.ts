import RAPIER from '@dimforge/rapier3d-compat';
import { Euler, HalfFloatType, NoToneMapping, ACESFilmicToneMapping, PCFSoftShadowMap, PerspectiveCamera, Quaternion, Scene, Vector3, WebGLRenderer } from 'three';
import { BloomEffect, EffectComposer, EffectPass, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { City, QUALITY, type Quality } from './world/city';
import { Sky } from './world/sky';
import { Traffic } from './world/traffic';
import { landmarks } from './world/landmarks';
import { env } from './world/shading';
import { json, type Teleport } from './world/data';
import { Vehicle, type Controls } from './car/vehicle';
import { CarModel } from './car/model';
import { Input, type Action } from './car/input';
import { Sound } from './car/sound';
import { Hud, loader, Menu, type Settings } from './ui/hud';

const DT = 1 / 240, CAMS = ['chase', 'bonnet', 'cockpit', 'free'] as const, store = 'newcastle-drive';
const carFiles = import.meta.glob('../assets/car/*.glb', { query: '?url', import: 'default' }) as Record<string, () => Promise<string>>;
const key = (import.meta.env.GOOGLE_MAPS_API_KEY as string | undefined) || '', params = new URLSearchParams(location.search);

async function start(): Promise<void> {
  const ui = document.getElementById('ui')!, load = loader(ui), canvas = document.getElementById('view') as HTMLCanvasElement;
  const s: Settings = { quality: 'medium', hour: 9.5, weather: 'dry', volume: 0.7, free: true, auto: true, tc: true, abs: true, flow: false, photoreal: false };
  try { Object.assign(s, JSON.parse(localStorage.getItem(store) ?? '{}')); } catch { /* first visit, or storage blocked */ } s.photoreal = false;
  const pq = params.get('q'); if (pq && QUALITY[pq]) s.quality = pq; if (params.has('hour')) s.hour = +params.get('hour')!; if (params.has('wet')) s.weather = params.get('wet') === '1' ? 'wet' : 'dry'; if (!QUALITY[s.quality]) s.quality = 'medium';
  const q: Quality = { ...QUALITY[s.quality]! }; if (params.has('view')) q.view = +params.get('view')!; if (params.get('traffic') === '0') q.traffic = 0;
  let gl: WebGLRenderer; try { gl = new WebGLRenderer({ canvas, antialias: !q.post, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('shot') }); } catch { load.say('This needs a browser with WebGL 2 switched on.'); return; }
  gl.setPixelRatio(Math.min(devicePixelRatio * (q.pixel < 1 ? q.pixel : 1), Math.max(1, q.pixel))); gl.shadowMap.enabled = q.shadow > 0; gl.shadowMap.type = PCFSoftShadowMap; gl.info.autoReset = false; gl.toneMapping = q.post ? NoToneMapping : ACESFilmicToneMapping; gl.toneMappingExposure = 0.92;
  await RAPIER.init(); const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); world.timestep = DT;
  const scene = new Scene(), cam = new PerspectiveCamera(60, 1, 0.12, 5000); let city: City;
  try { city = await City.load(world, q, load.say); } catch (e) { load.say('The city data is missing. Run "npm run data" first.'); console.error(e); return; }
  scene.add(city.root); load.say('Raising the landmarks'); await landmarks(city.root, world, city.heights, city.net, city.facade);
  const sky = new Sky(scene, gl, q.shadow), traffic = new Traffic(city.net, world, scene, q.traffic), model = new CarModel(); scene.add(model.root); for (const f of Object.values(carFiles).slice(0, 1)) await model.swap(await f()).catch((e) => console.error('Could not load your car model, using the built-in one', e));
  const hud = new Hud(ui, city.net, await json('data/minimap.json')), input = new Input(), sound = new Sound(), tele = city.places.teleports, home = tele.find((t) => t.key === 'monument')!;
  const car = new Vehicle(world, home.x, home.z, -home.y, home.r); car.auto = s.auto; car.tc = s.tc; car.abs = s.abs;
  let composer: EffectComposer | null = null, ao: InstanceType<typeof N8AOPostPass> | null = null;
  if (q.post) { composer = new EffectComposer(gl, { frameBufferType: HalfFloatType, multisampling: 0 }); composer.addPass(new RenderPass(scene, cam)); ao = new N8AOPostPass(scene, cam, 1, 1); Object.assign(ao.configuration, { aoRadius: 2.2, distanceFalloff: 0.6, intensity: 2.2, halfRes: s.quality !== 'high', gammaCorrection: false, transparencyAware: false }); ao.setQualityMode(s.quality === 'high' ? 'Medium' : 'Low'); composer.addPass(ao); composer.addPass(new EffectPass(cam, new BloomEffect({ intensity: 0.42, luminanceThreshold: 1.15, luminanceSmoothing: 0.35, mipmapBlur: true, radius: 0.62 }), new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }), new VignetteEffect({ darkness: 0.28, offset: 0.35 }), new SMAAEffect())); }
  const size = () => { const w = innerWidth, h = innerHeight; gl.setSize(w, h); composer?.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); }; addEventListener('resize', size); size();

  let mode = 0, lights = false, busy = false, frame = 0, acc = 0, wetGrip = 0, sunk = 0, upside = 0, stepsRun = 0; const view = { yaw: 0, pitch: 0, idle: 9 }, free = { p: new Vector3(), yaw: 0, pitch: -0.1 }, chase = { yaw: home.r, dist: 6, y: 0 };
  let photo: { update(): void; dispose(): void } | null = null;
  const safe: { x: number; y: number; z: number; h: number }[] = [];
  const save = () => { try { localStorage.setItem(store, JSON.stringify(s)); } catch { /* private window */ } };
  const place = async (x: number, y: number, z: number, h: number, wait = true): Promise<void> => { busy = true; if (wait) await city.settle(x, z); car.place(x, y, z, h); chase.yaw = h; view.yaw = view.pitch = 0; const d = new Vector3(Math.cos(h), 0, -Math.sin(h)); cam.position.set(x, y + 2, z).addScaledVector(d, -6); chase.y = y; safe.length = 0; world.step(); busy = false; };
  const go = async (t: Teleport): Promise<void> => { traffic.clear(); hud.note(t.name); await place(t.x, t.z, -t.y, t.r); if (Math.cos(t.look - t.r) < 0.8) { view.yaw = Math.atan2(Math.sin(t.look - t.r), Math.cos(t.look - t.r)); view.idle = -3; } };
  const menu = new Menu(ui, tele, s, !!key, { go: (t) => void go(t), change: (k) => { save(); if (k === 'quality') location.reload(); else if (k === 'auto') { car.auto = s.auto; if (car.gear === 0) car.gear = 1; } else if (k === 'tc') car.tc = s.tc; else if (k === 'abs') car.abs = s.abs; else if (k === 'volume') sound.volume = s.volume; else if (k === 'free') city.setGates(!s.free); else if (k === 'photoreal') void setPhoto(s.photoreal); } }); city.setGates(!s.free); sound.volume = s.volume;
  const setPhoto = async (on: boolean): Promise<void> => { photo?.dispose(); photo = null; if (on) { const m = await import('./world/photoreal'); photo = m.photoreal(key, scene, cam, gl, ui, () => { s.photoreal = false; menu.show(); hud.note('Google 3D view could not load. Check the key.'); city.root.visible = true; }); } city.root.visible = !on; };
  const reset = () => { const p = safe[0]; if (p) void place(p.x, p.y, p.z, p.h, false); else void go(home); };
  const flip = (k: 'free' | 'auto' | 'tc', on: string, off: string) => { s[k] = !s[k]; save(); hud.note(s[k] ? on : off); if (k === 'free') city.setGates(!s.free); if (k === 'auto') car.auto = s.auto; if (k === 'tc') car.tc = s.tc; };
  const act = (a: Action): void => {
    void sound.start().catch(() => {}); if (a === 'menu') { menu.toggle(); return; }
    if (menu.open) { if (a === 'confirm') menu.press(); if (a === 'back') menu.toggle(false); if (a === 'navUp') menu.nav(0, -1); if (a === 'navDown') menu.nav(0, 1); if (a === 'navLeft') menu.nav(-1, 0); if (a === 'navRight') menu.nav(1, 0); return; }
    if (a === 'up' || a === 'down') { if (car.auto) { car.auto = false; hud.note('Paddles: press G or X for automatic'); s.auto = false; } car.shift(a === 'up' ? 1 : -1); }
    if (a === 'camera') { mode = (mode + 1) % 4; view.yaw = view.pitch = 0; if (CAMS[mode] === 'free') { free.p.copy(cam.position); const e = new Euler().setFromQuaternion(cam.quaternion, 'YXZ'); free.yaw = e.y; free.pitch = e.x; } hud.note(`${CAMS[mode]![0]!.toUpperCase()}${CAMS[mode]!.slice(1)} camera`, 1.2); }
    if (a === 'reset') reset(); if (a === 'lights') { lights = !lights; hud.note(lights ? 'Lights on' : 'Lights automatic', 1.2); } if (a === 'auto') flip('auto', 'Automatic', 'Paddles'); if (a === 'tc') flip('tc', 'Traction control on', 'Traction control off'); if (a === 'free') flip('free', 'Free roam: every street is open', 'Obey access: bollards are up'); if (a === 'map') hud.zoom = (hud.zoom + 1) % 3;
  };
  input.onAction = act; input.onPad = (n) => { hud.note(n ? 'Controller connected' : 'Controller disconnected'); hud.hint(n ? 'Menu button for options' : 'Esc for menu'); }; hud.hint('Esc for menu');
  let drag = false; canvas.addEventListener('pointerdown', (e) => { drag = true; canvas.setPointerCapture(e.pointerId); void sound.start().catch(() => {}); }); canvas.addEventListener('pointerup', () => { drag = false; }); canvas.addEventListener('pointermove', (e) => { if (!drag) return; if (CAMS[mode] === 'free') { free.yaw -= e.movementX * 0.003; free.pitch = Math.max(-1.5, Math.min(1.5, free.pitch - e.movementY * 0.003)); } else { view.yaw -= e.movementX * 0.005; view.pitch = Math.max(-0.4, Math.min(1.1, view.pitch + e.movementY * 0.004)); view.idle = 0; } });
  addEventListener('keydown', () => void sound.start().catch(() => {}), { once: true });

  let ctl: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: 0, analog: false }, override: ((c: Vehicle) => Partial<Controls>) | null = null; const still: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: 1, analog: false }; let impact = 0;
  const step = (n: number): void => { for (let i = 0; i < n; i++) { const c = override ? { throttle: 0, brake: 0, steer: 0, handbrake: 0, analog: true, ...override(car) } : menu.open || CAMS[mode] === 'free' ? still : ctl; car.gripScale = 1 - 0.32 * wetGrip; car.update(c, DT); if (stepsRun++ % 4 === 0) traffic.update(DT * 4, car.pos, car.vel, impact); if (stepsRun % 4 === 0) impact = 0; world.step(); car.after(DT); impact = Math.max(impact, car.impact); } };
  const watch = (dt: number): void => {
    // Remember a few good places, so reset puts you back just before the trouble.
    const up = new Vector3(0, 1, 0).applyQuaternion(car.rot).y, ground = car.wheels.filter((w) => w.ground).length; const last = safe[safe.length - 1];
    if (ground === 4 && up > 0.94 && car.pos.y > 1.9 && (!last || Math.hypot(last.x - car.pos.x, last.z - car.pos.z) > 7)) { const f = new Vector3(1, 0, 0).applyQuaternion(car.rot); safe.push({ x: car.pos.x, y: car.pos.y - 0.42, z: car.pos.z, h: Math.atan2(-f.z, f.x) }); if (safe.length > 3) safe.shift(); }
    sunk = car.pos.y < 0.9 || !isFinite(car.pos.y) ? sunk + dt : 0; if (sunk > 0.7) { sunk = 0; hud.note('Into the river. Back on the road.'); reset(); } upside = up < 0.3 && car.vel.length() < 2 ? upside + dt : 0; if (upside > 2) { upside = 0; reset(); }
  };
  const P = new Vector3(), Q = new Quaternion(), ray = (from: Vector3, to: Vector3): number => { const d = to.clone().sub(from), l = d.length(); const h = world.castRay(new RAPIER.Ray(from, d.divideScalar(l)), l, true, undefined, 0x00020001); return h ? h.timeOfImpact / l : 1; };
  const aim = (dt: number): void => {
    const F = new Vector3(1, 0, 0).applyQuaternion(Q), sp = car.vel.length(), m = CAMS[mode]!; view.idle += dt; if (input.using === 'pad' && (input.look.x || input.look.y)) { view.idle = 0; if (m !== 'free') { view.yaw += (-input.look.x * 2.6 - view.yaw) * Math.min(1, dt * 7); view.pitch += (input.look.y * 0.5 - view.pitch) * Math.min(1, dt * 7); } } else if (view.idle > (input.using === 'pad' ? 0.15 : 2.5) && (sp > 2 || input.using === 'pad')) { view.yaw *= Math.exp(-dt * 4); view.pitch *= Math.exp(-dt * 4); }
    model.view(m === 'cockpit'); cam.up.set(0, 1, 0); let fov = 58;
    if (m === 'free') { const k = input.keys, v = new Vector3((k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0), (k.has('Space') ? 1 : 0) - (k.has('ShiftLeft') ? 1 : 0), (k.has('KeyS') ? 1 : 0) - (k.has('KeyW') ? 1 : 0)); if (input.using === 'pad' && input.pad) { const a = input.pad.axes, z = (x = 0) => (Math.abs(x) < 0.14 ? 0 : x); v.set(z(a[0]), (input.pad.buttons[7]?.value ?? 0) - (input.pad.buttons[6]?.value ?? 0), z(a[1])); free.yaw -= input.look.x * dt * 2; free.pitch = Math.max(-1.5, Math.min(1.5, free.pitch - input.look.y * dt * 1.6)); } cam.quaternion.setFromEuler(new Euler(free.pitch, free.yaw, 0, 'YXZ')); free.p.addScaledVector(v.applyQuaternion(cam.quaternion), dt * (k.has('ControlLeft') ? 90 : 24)); free.p.y = Math.max(free.p.y, 1.6); cam.position.copy(free.p); }
    else if (m === 'chase') { const h = Math.atan2(-F.z, F.x), slip = sp > 3 ? Math.atan2(-car.vel.z, car.vel.x) : h, back = car.speed < -1.5 ? h : h + Math.atan2(Math.sin(slip - h), Math.cos(slip - h)) * 0.35; chase.yaw += Math.atan2(Math.sin(back - chase.yaw), Math.cos(back - chase.yaw)) * (1 - Math.exp(-dt * 5.5)); chase.y += (P.y - chase.y) * (1 - Math.exp(-dt * 12)); const a = chase.yaw + view.yaw, dist = 5.5 + sp * 0.014, hgt = 1.42 + view.pitch * 4.5, eye = new Vector3(P.x, chase.y + 0.75, P.z), want = new Vector3(P.x - Math.cos(a) * dist, chase.y + Math.max(0.35, hgt), P.z + Math.sin(a) * dist), t = ray(eye, want); cam.position.lerpVectors(eye, want, Math.max(0.24, t < 1 ? t - 0.07 : 1)); cam.lookAt(P.x + Math.cos(a) * 2.6, chase.y + 0.62, P.z - Math.sin(a) * 2.6); fov = 58 + Math.min(17, sp * 0.24); }
    else { const local = m === 'bonnet' ? new Vector3(0.95, 0.72, 0) : new Vector3(-0.16, 0.655, 0.37); if (m === 'cockpit') local.add(new Vector3(-car.accel.dot(F) * 0.0016, 0, 0)); cam.position.copy(local).applyQuaternion(Q).add(P); const e = new Quaternion().setFromEuler(new Euler(-view.pitch * 0.6, view.yaw - Math.PI / 2 - (m === 'cockpit' ? car.steer * 0.18 : 0), 0, 'YXZ')); cam.quaternion.copy(Q).multiply(e); if (m === 'cockpit') cam.quaternion.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.05)); fov = m === 'cockpit' ? 66 : 64 + Math.min(12, sp * 0.18); }
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 5); cam.updateProjectionMatrix(); }
  };
  const info = { calls: 0, triangles: 0, fps: 0 };
  const draw = (dt: number): void => {
    env.uTime!.value = (env.uTime!.value as number) + dt; if (s.flow) s.hour = (s.hour + dt / 60) % 24; sky.set(s.hour, s.weather === 'wet' ? 1 : 0); wetGrip += ((s.weather === 'wet' ? 1 : 0) - wetGrip) * Math.min(1, dt); const a = Math.min(1, acc / DT); P.lerpVectors(car.prevPos, car.pos, a); Q.slerpQuaternions(car.prevRot, car.rot, a);
    model.lights = lights; model.update(car, P, sky.night, dt); model.root.quaternion.copy(Q); if (CAMS[mode] === 'cockpit' && frame % 2 === 0) model.dash(car); aim(dt); cam.updateMatrixWorld(); sky.update(dt, cam, CAMS[mode] === 'free' ? cam.position : P); city.update(car.pos, cam.position); photo?.update();
    gl.info.reset(); if (composer) composer.render(dt); else gl.render(scene, cam); info.calls = gl.info.render.calls; info.triangles = gl.info.render.triangles;
  };
  let last = performance.now(), fpsT = 0, fpsN = 0, hitch = 0; const debug = params.has('debug');
  const tick = (now: number): void => {
    requestAnimationFrame(tick); const dt = Math.min(0.1, (now - last) / 1000); last = now; frame++; ctl = input.read(dt, menu.open); if (!busy && !paused) { acc += Math.min(dt, 0.05); const n = Math.floor(acc / DT); acc -= n * DT; step(n); watch(dt); if (car.impact > 1 && hitch <= 0) { input.rumble(car.impact / 8, car.impact / 6, 160); hitch = 0.15; } hitch -= dt; const sl = Math.max(...car.wheels.map((w) => w.slide)); if (frame % 5 === 0 && hitch <= 0) input.rumble(Math.max(0, sl - 1.5) * 0.05, Math.max(0, sl - 1) * 0.07 + (car.absOn > 0.5 ? 0.3 : 0) + (car.rpm > 8900 ? 0.15 : 0), 90); }
    if (!held) draw(dt); hud.update(car, dt, lights || sky.night > 0.35, frame); hud.el.classList.toggle('off', menu.open); sound.update(car, CAMS[mode] === 'cockpit', wetGrip, input.horn && !menu.open, menu.open || document.hidden); fpsT += dt; fpsN++; if (fpsT > 0.5) { info.fps = fpsN / fpsT; fpsT = fpsN = 0; if (debug) hud.debug.textContent = `${info.fps.toFixed(0)} fps\n${info.calls} draws\n${(info.triangles / 1e6).toFixed(2)}M triangles\n${city.chunks.size} chunks\n${car.pos.x.toFixed(1)}, ${(-car.pos.z).toFixed(1)}, ${car.pos.y.toFixed(1)}`; }
  };
  let paused = false, held = false;
  load.say('Parking on Grey Street'); await go(home); const from = params.get('at'); if (from) { const t = tele.find((x) => x.key === from); if (t) await go(t); }
  requestAnimationFrame(tick); load.done(); if (!params.has('nomenu')) menu.toggle(true);
  // For the automated checks in tests/.
  Object.assign(window, { game: { car, net: city.net, sound, city, world, s, sky, cam, input, traffic, info, model, menu, hud, tele, gl, act, place, go: (k: string) => go(tele.find((t) => t.key === k)!), setMode: (m: string) => { mode = CAMS.indexOf(m as 'chase'); }, free, drive: (f: typeof override) => { override = f; }, run: (n: number) => { step(n); watch(n * DT); }, pause: (p: boolean) => { paused = p; }, hold: (h: boolean) => { held = h; }, draw: (dt = 0.016) => draw(dt), solid: () => { city.update(car.pos, car.pos); }, street: () => hud.findStreet(car.pos.x, car.pos.y - 0.4, car.pos.z), scene, composer, ready: true } });
}
void start();
