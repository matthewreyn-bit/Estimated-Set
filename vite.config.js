import { defineConfig } from 'vite';

// Every build gets an id. The app compares it with dist/version.json on start, so a phone
// showing an old saved copy of the page reloads itself (see checkForUpdate in main.js).
const BUILD = Date.now().toString(36);

// base './' so the built app works from any folder or static host.
export default defineConfig({
  base: './',
  build: { outDir: 'dist', assetsInlineLimit: 0 },
  define: { __BUILD__: JSON.stringify(BUILD) },
  plugins: [
    {
      name: 'version-file',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD }) });
      },
    },
  ],
});
