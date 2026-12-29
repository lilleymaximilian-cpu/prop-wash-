import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, SRGBColorSpace } from 'three';

/** Files made by pipeline/: see pipeline/chunkio.py for the layout. */
export type Arr = Int16Array | Int8Array | Uint8Array | Uint16Array | Uint32Array | Float32Array;
export interface RawMesh { [k: string]: Arr | [number, number, number][] }
const T = { int16: Int16Array, int8: Int8Array, uint8: Uint8Array, uint16: Uint16Array, uint32: Uint32Array, float32: Float32Array } as const;

export async function readChunk(url: string): Promise<Record<string, RawMesh> | null> {
  const r = await fetch(url);
  if (!r.ok || (r.headers.get('content-type') ?? '').includes('html')) return null;
  const b = await r.arrayBuffer(), n = new DataView(b).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))) as Record<string, Record<string, unknown>>;
  const out: Record<string, RawMesh> = {};
  for (const [name, h] of Object.entries(head)) {
    const m: RawMesh = {};
    for (const [k, v] of Object.entries(h)) {
      const a = v as [string, number, number];
      if (Array.isArray(v) && typeof a[0] === 'string') m[k] = new T[a[0] as keyof typeof T](b, 4 + n + a[1], a[2]);
      else m[k] = v as [number, number, number][];
    }
    out[name] = m;
  }
  return out;
}

export interface Road { n?: string | null; c: string; w: number; l: number; o: number; a: string; v: number; k: number[]; p: number[] }
export interface Net { x0: number; y0: number; x1: number; y1: number; cell: number; chunk: number; roads: Road[]; signals: { r: number; s: number; f: number }[] }
export interface Teleport { key: string; name: string; x: number; y: number; z: number; r: number; look: number; at: [number, number]; street: string | null }
export interface Gate { x: number; y: number; z: number; r: number; w: number; k: string; n: string | null }
export const json = async <X>(u: string): Promise<X> => (await fetch(u)).json() as Promise<X>;

/** Ground height anywhere (game axes: x east, z south). */
export class Heights {
  readonly nx: number; readonly ny: number;
  constructor(readonly h: Int16Array, readonly net: Net) {
    this.nx = (net.x1 - net.x0) / net.cell + 1; this.ny = (net.y1 - net.y0) / net.cell + 1;
  }
  at(x: number, z: number): number {
    const n = this.net, u = Math.min(Math.max((x - n.x0) / n.cell, 0), this.nx - 1.001), v = Math.min(Math.max((-z - n.y0) / n.cell, 0), this.ny - 1.001);
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * this.nx + i, h = this.h;
    return ((h[k]! * (1 - a) + h[k + 1]! * a) * (1 - b) + (h[k + this.nx]! * (1 - a) + h[k + this.nx + 1]! * a) * b) / 128;
  }
}

/** A tall sheet of square tiles as one array texture, so a whole street is one draw. */
export async function sheet(url: string, srgb: boolean, aniso: number, half = false, mask?: string): Promise<DataArrayTexture> {
  const img = await createImageBitmap(await (await fetch(url)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const n = img.width, k = img.height / n, s = half ? n / 2 : n, c = new OffscreenCanvas(s, s), g = c.getContext('2d', { willReadFrequently: true })!;
  const data = new Uint8Array(s * s * 4 * k);
  for (let i = 0; i < k; i++) { g.clearRect(0, 0, s, s); g.drawImage(img, 0, i * n, n, n, 0, 0, s, s); data.set(g.getImageData(0, 0, s, s).data, i * s * s * 4); }
  img.close();
  if (mask) { // glass (or height) goes in alpha
    const mi = await createImageBitmap(await (await fetch(mask)).blob(), { colorSpaceConversion: 'none' });
    for (let i = 0; i < k; i++) { g.drawImage(mi, 0, i * n, n, n, 0, 0, s, s); const d = g.getImageData(0, 0, s, s).data; for (let q = 0; q < s * s; q++) data[(i * s * s + q) * 4 + 3] = d[q * 4]!; } mi.close();
  }
  const t = new DataArrayTexture(data, s, s, k);
  t.format = RGBAFormat; t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}
