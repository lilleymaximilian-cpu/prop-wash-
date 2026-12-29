import { defineConfig } from 'vite';
// The key only ever comes from your own .env, and only the optional Google view uses it.
export default defineConfig({ base: './', envPrefix: ['VITE_', 'GOOGLE_MAPS_API_KEY'], build: { target: 'es2022', chunkSizeWarningLimit: 4000 }, optimizeDeps: { esbuildOptions: { target: 'es2022' } }, test: { include: ['tests/*.test.ts'] } } as never);
