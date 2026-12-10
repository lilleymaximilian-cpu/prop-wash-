import { mulberry32 } from '../world/builder';

/**
 * Run `build` with Math.random replaced by a seeded generator, so anything it
 * builds at random comes out the same on every machine. Math.random is put
 * back afterwards, even if `build` throws.
 */
export function withSeed<T>(seed: number, build: () => T): T {
  const original = Math.random;
  Math.random = mulberry32(seed);
  try {
    return build();
  } finally {
    Math.random = original;
  }
}
