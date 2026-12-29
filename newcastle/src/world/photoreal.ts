import { Group, Matrix4, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import { TilesRenderer } from '3d-tiles-renderer';
import { GoogleCloudAuthPlugin, GLTFExtensionsPlugin } from '3d-tiles-renderer/plugins';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';

/**
 * Optional: Google Photorealistic 3D Tiles, streamed live and only looked at. Nothing is saved or
 * measured, and the road surface, collisions and heights all still come from the open data.
 */
export function photoreal(key: string, scene: Scene, cam: PerspectiveCamera, gl: WebGLRenderer, ui: HTMLElement, failed: () => void): { update(): void; dispose(): void } {
  const t = new TilesRenderer(); t.registerPlugin(new GoogleCloudAuthPlugin({ apiToken: key, autoRefreshToken: true })); const draco = new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/'); t.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: draco })); t.setCamera(cam); t.setResolutionFromRenderer(cam, gl);
  // Grey's Monument on the WGS84 ellipsoid: its published position, and the ground height plus the local geoid separation (about 50 m).
  const lat = 54.97385 * Math.PI / 180, lon = -1.61315 * Math.PI / 180, holder = new Group(), m = new Matrix4(); t.ellipsoid.getEastNorthUpFrame(lat, lon, 50, m); holder.matrixAutoUpdate = false; holder.matrix.copy(new Matrix4().makeRotationX(-Math.PI / 2)).multiply(m.invert()); holder.add(t.group); scene.add(holder);
  const a = document.createElement('div'); a.className = 'gattr'; ui.append(a); let dead = false; t.addEventListener('load-error', () => { if (!dead && !t.root) { dead = true; stop(); failed(); } });
  const stop = () => { scene.remove(holder); t.dispose(); draco.dispose(); a.remove(); };
  return { update: () => { if (dead) return; cam.updateMatrixWorld(); t.setResolutionFromRenderer(cam, gl); t.update(); a.textContent = `Google · ${t.getAttributions().map((x) => String(x.value)).join(' ')}`; }, dispose: () => { if (!dead) { dead = true; stop(); } } };
}
