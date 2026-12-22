import { Fog, PCFSoftShadowMap, Scene, WebGLRenderer } from 'three';
import { config } from '../config';
import { graphicsPreset } from '../settings';

/** Creates the WebGL renderer and scene, and keeps the canvas sized to the window. */
export function createRenderer(parent: HTMLElement): { renderer: WebGLRenderer; scene: Scene } {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, graphicsPreset().pixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight);
  // Checking every shader for mistakes makes the browser wait for each one: only while developing.
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  renderer.shadowMap.enabled = true;
  // Plain PCF: hardware-filtered shadow edges, much cheaper per pixel than PCFSoft for little visible difference.
  renderer.shadowMap.type = PCFSoftShadowMap;
  parent.appendChild(renderer.domElement);
  window.addEventListener('resize', () => renderer.setSize(window.innerWidth, window.innerHeight));

  const scene = new Scene();
  scene.fog = new Fog(config.graphics.horizonColor, config.graphics.fogNear, config.graphics.fogFar);
  return { renderer, scene };
}
