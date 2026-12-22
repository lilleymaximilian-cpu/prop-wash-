import { Fog, PCFSoftShadowMap, Scene, WebGLRenderer } from 'three';
import { config } from '../config';
import { graphicsPreset } from '../settings';
import { quickSoftShadows } from './shadowFilter';
import { SHADOW_LAYER } from './sky';

/** Creates the WebGL renderer and scene, and keeps the canvas sized to the window. */
export function createRenderer(parent: HTMLElement): { renderer: WebGLRenderer; scene: Scene } {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, graphicsPreset().pixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight);
  // Checking every shader for mistakes makes the browser wait for each one: only while developing.
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  renderer.shadowMap.enabled = true;
  // Soft edges, with the readings that make no difference left out.
  quickSoftShadows();
  renderer.shadowMap.type = PCFSoftShadowMap;
  // three.js casts shadows only from what the player's camera can see, so
  // stand-ins that exist just to cast one (SHADOW_LAYER) are let in for that pass alone.
  const castShadows = renderer.shadowMap.render;
  renderer.shadowMap.render = (lights, world, camera) => {
    camera.layers.enable(SHADOW_LAYER);
    castShadows.call(renderer.shadowMap, lights, world, camera);
    camera.layers.disable(SHADOW_LAYER);
  };
  parent.appendChild(renderer.domElement);
  window.addEventListener('resize', () => renderer.setSize(window.innerWidth, window.innerHeight));

  const scene = new Scene();
  scene.fog = new Fog(config.graphics.horizonColor, config.graphics.fogNear, config.graphics.fogFar);
  return { renderer, scene };
}
