import { Bone, BufferAttribute, BufferGeometry, Matrix4, MeshStandardMaterial, Skeleton, SkinnedMesh, Sphere, Vector3 } from 'three';
import { P, newAngles, solve } from '../strike/humanoid';
import { followOperatorLight } from '../strike/operatorModel';
import { SHADOW_LAYER } from '../world/sky';

/**
 * Patient Zero's body: one sculpted mesh (public/models/zero.bin: a detailed
 * version and a light one for further away and for the shadow) that bends with
 * the same joints as every other zombie, plus a jaw and ankles. Drawn in one
 * go; the shader works out skin, bone, fungus and gown from how much of each
 * there is at every vertex, so there are no textures.
 */

/** Which body part each bone follows. After them come the jaw and the feet, which are worked out. */
const FOLLOWS = [P.pelvis, P.torso, P.head, P.armUL, P.armLL, P.armUR, P.armLR, P.legUL, P.legLL, P.legUR, P.legLR] as const;
const JAW = FOLLOWS.length;
const FEET = JAW + 1;
const BONES = JAW + 3;
/** He was sculpted with his arms held this far out from his sides (radians). */
const ARMS_OUT = 0.5;
/** Where the jaw hangs from, in the head's frame, and how far it closes from the sculpted scream. */
const HINGE = new Vector3(0, 0.125, -0.06);
const SHUT = 0.42;
const ANKLE = new Vector3(0, -0.4, 0);

const VERTEX = `
attribute vec4 share; attribute vec4 marks;
varying vec3 vRest; varying vec4 vShare; varying vec4 vMarks; varying vec3 vLit;
vec3 zFrom(vec3 at, float power, float reach) { vec3 d = at - position; float r = length(d); return vec3(0.34, 1.0, 0.16) * power * (0.25 + 0.75 * max(dot(normal, d / r), 0.0)) / (1.0 + r * r / (reach * reach)); }
`;
const FRAGMENT = `
varying vec3 vRest; varying vec4 vShare; varying vec4 vMarks; varying vec3 vLit;
float zHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float zNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(zHash(i), zHash(i + vec3(1, 0, 0)), f.x), mix(zHash(i + vec3(0, 1, 0)), zHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(zHash(i + vec3(0, 0, 1)), zHash(i + vec3(1, 0, 1)), f.x), mix(zHash(i + vec3(0, 1, 1)), zHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
`;

let material: MeshStandardMaterial | null = null;
function makeMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = VERTEX + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vShare = share; vMarks = marks;\n// What his growths light: his head and shoulders, and up and down his front.\nvLit = zFrom(vec3(-0.12, 1.86, -0.12), 1.5, 0.16) + zFrom(vec3(0.07, 1.38, -0.34), 1.3, 0.2) + zFrom(vec3(-0.27, 1.66, -0.12), 0.8, 0.1);');
    sh.fragmentShader = FRAGMENT + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float zAo = vMarks.x; float zFar = vMarks.y;
        float zA = zNoise(vRest * 13.0) * 0.6 + zNoise(vRest * 31.0) * 0.4;
        float zB = zNoise(vRest * 22.0 + 11.0) * 0.6 + zNoise(vRest * 57.0) * 0.4;
        float zPx = length(fwidth(vRest));
        float zC = zPx < 0.012 ? zNoise(vRest * 140.0) : 0.5;
        vec3 zBlood = vec3(0.105, 0.006, 0.005);
        float zDrip = zNoise(vRest * vec3(46.0, 7.0, 46.0)) * 0.6 + zNoise(vRest * vec3(95.0, 22.0, 95.0)) * 0.4;
        // Dead skin: pale, sickly and bruised in patches, sores, blood round the mouth.
        vec3 zSkin = mix(vec3(0.42, 0.39, 0.31), vec3(0.23, 0.26, 0.17), smoothstep(0.35, 0.65, zA));
        zSkin = mix(zSkin, vec3(0.20, 0.09, 0.15), smoothstep(0.5, 0.68, zB) * 0.75);
        zSkin = mix(zSkin, vec3(0.26, 0.05, 0.04), smoothstep(0.62, 0.72, 1.0 - zB) * 0.8) * (0.7 + 0.6 * zC);
        float zMouth = 1.0 - smoothstep(0.045, 0.085, length((vRest - vec3(0.0, 1.665, -0.13)) * vec3(1.0, 0.85, 1.0)));
        float zWet = zMouth * smoothstep(0.38, 0.55, zB + 0.12) * smoothstep(1.725, 1.69, vRest.y);
        zSkin = mix(zSkin, zBlood, zWet);
        float zThroat = 1.0 - smoothstep(0.052, 0.072, length((vRest - vec3(0.0, 1.655, -0.075)) * vec3(1.1, 0.85, 1.0)));
        float zSocket = 1.0 - smoothstep(0.012, 0.028, length(vec3(abs(vRest.x) - 0.0315, vRest.y - 1.753, vRest.z + 0.125)));
        zSkin *= (1.0 - 0.94 * zThroat) * (1.0 - 0.93 * zSocket);
        // Glowing veins creeping out from the growths.
        float zNear = exp(-zFar * zFar * 9.0) + 0.2 * exp(-zFar * 2.0);
        vec3 zW = vRest * 15.0 + 1.4 * vec3(zA, zB, zNoise(vRest * 12.0 + 17.0));
        float zVein = zNear > 0.02 && vShare.x > 0.1 ? (1.0 - smoothstep(0.0, 0.05, abs(zNoise(zW) - 0.5))) * zNear : 0.0;
        vec3 zGown = vec3(0.27, 0.32, 0.32) * (0.6 + 0.5 * zB + 0.2 * zC);
        zGown = mix(zGown, vec3(0.075, 0.062, 0.034), clamp(smoothstep(0.38, 0.68, zA) * 0.8 + smoothstep(1.15, 0.55, vRest.y) * (0.35 + 0.8 * zDrip), 0.0, 0.92));
        vec2 zDot = abs(fract(vec2(vRest.x + vRest.z * 0.4, vRest.y) * 34.0) - 0.5);
        zGown = mix(zGown, vec3(0.10, 0.17, 0.27), (1.0 - smoothstep(0.10, 0.17, length(zDot))) * 0.6 * (1.0 - smoothstep(0.003, 0.009, zPx)));
        float zRun = 1.0 - smoothstep(0.0, 0.24, length((vRest - vec3(0.02, 1.5, -0.13)) * vec3(1.1, 0.5, 1.0)));
        float zSoak = clamp(smoothstep(0.42, 0.56, zDrip * 0.62 + zRun * 0.55) * smoothstep(0.0, 0.25, zRun + 0.05) + smoothstep(0.62, 0.7, zDrip * 0.6 + zA * 0.45) * 0.9, 0.0, 1.0);
        zGown = mix(zGown, zBlood, zSoak * 0.93);
        vec3 zBone = mix(mix(vec3(0.55, 0.46, 0.28), vec3(0.22, 0.14, 0.07), smoothstep(0.35, 0.65, zC)), zBlood * 1.3, smoothstep(0.5, 0.65, zB) * 0.7);
        vec3 zFungus = mix(vec3(0.07, 0.15, 0.02), vec3(0.30, 0.42, 0.08), zB);
        // Crisp where one meets another, however few vertices there are.
        vec4 zS = pow(vShare, vec4(3.0)); zS /= dot(zS, vec4(1.0)) + 1e-4;
        diffuseColor.rgb = (zSkin * zS.x + zBone * zS.y + zFungus * zS.z + zGown * zS.w);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.6, 0.56), smoothstep(0.4, 0.6, vMarks.w));
        diffuseColor.rgb *= mix(0.25, 1.0, zAo);
        float zEye = smoothstep(0.35, 0.65, vMarks.z);
        float zRough = mix(0.62, 0.25, zWet) * zS.x + 0.35 * zS.y + 0.22 * zS.z + mix(0.9, 0.35, zSoak) * zS.w;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(zRough + (zC - 0.5) * 0.15, 0.12, 1.0);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float zNv = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
        if (zPx < 0.004) {
          // Skin creases, cloth and warts, up close.
          float zH = (zC * 0.0016 * (1.0 - zS.w * 0.6) + zNoise(vRest * 75.0) * 0.003 * (zS.x + zS.z)) * (1.0 - smoothstep(0.002, 0.004, zPx));
          vec3 zX = dFdx(-vViewPosition); vec3 zY = dFdy(-vViewPosition);
          vec3 zR = cross(zY, normal); vec3 zT = cross(normal, zX);
          float zD = dot(zX, zR);
          normal = normalize(abs(zD) * normal - sign(zD) * (dFdx(zH) * zR + dFdy(zH) * zT));
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float zPit = zS.z > 0.05 ? smoothstep(0.62, 0.85, zNoise(vRest * 95.0)) : 0.0;
        vec3 zGlow = mix(vec3(0.09, 0.42, 0.02), vec3(0.42, 0.92, 0.10), zA) * (0.3 + 0.75 * pow(zNv, 1.5)) + vec3(0.45, 0.6, 0.18) * zPit;
        totalEmissiveRadiance += zGlow * zS.z * mix(0.35, 1.0, zAo) + vec3(0.2, 0.75, 0.05) * zVein * zVein * zS.x * 0.8 + vec3(0.85, 1.0, 0.25) * zEye * 1.3;
        // The growths light the rest of him, and a sickly rim picks him out of the dark.
        float zRim = pow(1.0 - zNv, 3.0);
        totalEmissiveRadiance += (1.0 - zS.z) * zAo * (diffuseColor.rgb * (vec3(0.09, 0.10, 0.10) + vLit) + vec3(0.10, 0.26, 0.08) * zRim * 0.4);`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= mix(0.3, 1.0, zAo); reflectedLight.indirectSpecular *= zAo * zAo;');
  };
  followOperatorLight(m);
  return m;
}

let geometry: { detailed: BufferGeometry; simple: BufferGeometry } | null = null;
let asked: Promise<void> | null = null;
const inverses: Matrix4[] = [];

function read(buf: ArrayBuffer, at: number): BufferGeometry {
  const [n, k] = new Uint32Array(buf, at, 2) as unknown as [number, number];
  const g = new BufferGeometry();
  let o = at + 8;
  const packed = new Int16Array(buf, o, n * 4);
  const position = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) position[i * 3 + j] = packed[i * 4 + j]! / 16000;
  o += n * 8;
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(new Int8Array(buf, o, n * 4), 4, true));
  g.setAttribute('share', new BufferAttribute(new Uint8Array(buf, o + n * 4, n * 4), 4, true));
  g.setAttribute('marks', new BufferAttribute(new Uint8Array(buf, o + n * 8, n * 4), 4, true));
  g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(buf, o + n * 12, n * 4), 4));
  g.setAttribute('skinWeight', new BufferAttribute(new Uint8Array(buf, o + n * 16, n * 4), 4, true));
  g.setIndex(new BufferAttribute(new Uint16Array(buf, o + n * 20, k), 1));
  return g;
}

/** Load Patient Zero's model, once (when a zombie run starts, long before he's due). Until it's here, or if it fails, he's drawn from simple shapes. */
export function loadBossModel(): Promise<void> {
  return (asked ??= load());
}

async function load(): Promise<void> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}models/zero.bin`);
    if (!res.ok) throw new Error(`${res.status}`);
    const buf = await res.arrayBuffer();
    const first = new Uint32Array(buf, 0, 1)[0]!;
    const angles = newAngles();
    angles[P.armUL * 3 + 2] = -ARMS_OUT;
    angles[P.armUR * 3 + 2] = ARMS_OUT;
    const frames = Array.from({ length: angles.length / 3 }, () => new Matrix4());
    solve(new Matrix4(), angles, frames);
    const places = Array.from({ length: BONES }, () => new Matrix4());
    bonesOf(frames, 0, places);
    inverses.push(...places.map((p) => p.invert()));
    geometry = { detailed: read(buf, 8), simple: read(buf, 8 + first) };
    material = makeMaterial();
  } catch (e) {
    console.warn('Patient Zero model failed to load; using the simple one', e);
  }
}

export const bossReady = (): boolean => geometry !== null;

const m = new Matrix4();
/** Every bone's place (world) in this pose; `shut` closes the jaw (0 the full scream .. 1). */
function bonesOf(frames: readonly Matrix4[], shut: number, out: readonly Matrix4[]): void {
  FOLLOWS.forEach((p, i) => out[i]!.copy(frames[p]!));
  out[JAW]!.copy(frames[P.head]!).multiply(m.makeRotationX(shut * SHUT).setPosition(HINGE)).multiply(m.makeTranslation(-HINGE.x, -HINGE.y, -HINGE.z));
  for (const [i, part] of [P.legLL, P.legLR].entries()) {
    const shin = frames[part]!;
    // Keep the sole level while the shin is anywhere near upright; otherwise the toes point.
    const e = shin.elements;
    const y = e[5]! / Math.hypot(e[4]!, e[5]!, e[6]!);
    const level = Math.max(-0.7, Math.min(0.5, Math.atan2(e[9]!, e[5]!)));
    const k = Math.max(0, Math.min(1, (y - 0.1) / 0.45));
    out[FEET + i]!.copy(shin).multiply(m.makeRotationX(-0.6 * (1 - k) + level * k).setPosition(ANKLE)).multiply(m.makeTranslation(-ANKLE.x, -ANKLE.y, -ANKLE.z));
  }
}

/** His body in the scene. */
export class BossBody {
  readonly mesh: SkinnedMesh;
  /** Casts the shadow, always from the light model. */
  private readonly shadow: SkinnedMesh;
  private readonly bones = Array.from({ length: BONES }, () => new Bone());
  private readonly places = this.bones.map((b) => b.matrixWorld);

  constructor() {
    const { detailed, simple } = geometry!;
    this.mesh = new SkinnedMesh(detailed, material!);
    this.shadow = new SkinnedMesh(simple, material!);
    const skeleton = new Skeleton(this.bones, inverses);
    for (const s of [this.mesh, this.shadow]) {
      s.bindMode = 'detached';
      s.bind(skeleton, new Matrix4());
      s.matrixAutoUpdate = false;
    }
    this.mesh.receiveShadow = true;
    this.shadow.castShadow = true;
    this.shadow.layers.set(SHADOW_LAYER);
    this.mesh.add(this.shadow);
    this.shadow.boundingSphere = this.mesh.boundingSphere = new Sphere(new Vector3(), 3.2);
  }

  /** Put him in the pose of `frames` (world, one per body part). */
  pose(frames: readonly Matrix4[], shut: number, near: boolean, shadow: boolean): void {
    bonesOf(frames, shut, this.places);
    this.mesh.geometry = near ? geometry!.detailed : geometry!.simple;
    this.shadow.visible = shadow;
    this.mesh.visible = true;
    this.mesh.boundingSphere!.center.setFromMatrixPosition(frames[P.torso]!);
  }
}
