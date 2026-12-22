import { ShaderChunk } from 'three';

/**
 * Soft shadow edges for less work, in every material. three.js takes 16
 * readings of the shadow map for each point of every surface. Nearly all of
 * those points are wholly in the sun or wholly in the shade, so here the
 * corners and the middle of the same patch are read first, and the rest only
 * where they disagree: at a shadow's edge. Surfaces turned away from the sun
 * aren't looked up at all, as no sunlight reaches them either way.
 *
 * Call it before the first material is made ready. If a new three.js words
 * its shaders differently, they're left as they are.
 */
export function quickSoftShadows(): void {
  const chunk = ShaderChunk as Record<string, string>;
  const swap = (name: string, from: string, to: string) => {
    if (chunk[name]!.split(from).length === 2) chunk[name] = chunk[name]!.replace(from, to);
  };
  const tap = (x: number, y: number) => `texture2DCompare( shadowMap, uv + vec2( ${x.toFixed(1)} * dx, ${y.toFixed(1)} * dy ), shadowCoord.z )`;
  swap(
    'shadowmap_pars_fragment',
    'uv -= f * texelSize;\n',
    `uv -= f * texelSize;
			float quick = ${tap(-1, -1)} + ${tap(2, -1)} + ${tap(-1, 2)} + ${tap(2, 2)} + ${tap(0, 0)};
			if ( quick < 0.5 || quick > 4.5 ) shadow = quick * 0.2;
			else
`,
  );
  swap(
    'lights_fragment_begin',
    'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]',
    'directLight.color *= ( directLight.visible && receiveShadow && dot( geometryNormal, directLight.direction ) > 0.0 ) ? getShadow( directionalShadowMap[ i ]',
  );
}
