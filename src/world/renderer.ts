import { Color, Fog, Scene, WebGLRenderer } from 'three';
import { config } from '../config';

/** Creates the WebGL renderer and scene, and keeps the canvas sized to the window. */
export function createRenderer(parent: HTMLElement): { renderer: WebGLRenderer; scene: Scene } {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, config.graphics.maxPixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight);
  parent.appendChild(renderer.domElement);
  window.addEventListener('resize', () => renderer.setSize(window.innerWidth, window.innerHeight));

  const scene = new Scene();
  scene.background = new Color(config.graphics.skyColor);
  scene.fog = new Fog(config.graphics.skyColor, config.graphics.fogNear, config.graphics.fogFar);
  return { renderer, scene };
}
