import { Fog, PCFSoftShadowMap, Scene, WebGLRenderer } from 'three';
import { config } from '../config';

/** Creates the WebGL renderer and scene, and keeps the canvas sized to the window. */
export function createRenderer(parent: HTMLElement): { renderer: WebGLRenderer; scene: Scene } {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, config.graphics.maxPixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  parent.appendChild(renderer.domElement);
  window.addEventListener('resize', () => renderer.setSize(window.innerWidth, window.innerHeight));

  const scene = new Scene();
  scene.fog = new Fog(config.graphics.horizonColor, config.graphics.fogNear, config.graphics.fogFar);
  return { renderer, scene };
}
