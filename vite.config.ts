import { defineConfig } from 'vite';

export default defineConfig({
  // Relative paths, so the built game works from any folder (e.g. GitHub Pages at /prop-wash-/).
  base: './',
  server: { open: true },
  // main.ts awaits Rapier's WebAssembly at top level, which needs an ES2022 target.
  // The Rapier WebAssembly is embedded in the bundle, so allow a larger chunk.
  build: { target: 'es2022', chunkSizeWarningLimit: 3000 },
  optimizeDeps: { esbuildOptions: { target: 'es2022' } },
});
