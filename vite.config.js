import { defineConfig } from 'vite';

// base './' so the built app works from any folder or static host.
export default defineConfig({
  base: './',
  build: { outDir: 'dist', assetsInlineLimit: 0 },
});
