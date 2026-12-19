import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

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
      // The first paint (owner, Dec 19): the app's title on black, in its own typeface, embedded in the page so it
      // shows before anything else loads; the opening then fades the scene in over it (opening.js).
      name: 'opening-title',
      transformIndexHtml: { order: 'pre', handler(html) {
        const font = readFileSync(new URL('./node_modules/@fontsource/limelight/files/limelight-latin-400-normal.woff2', import.meta.url)).toString('base64');
        return html.replace('/*title-font*/', `@font-face { font-family: 'Limelight'; font-display: block; src: url(data:font/woff2;base64,${font}) format('woff2'); }`);
      } },
    },
    {
      name: 'version-file',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD }) });
      },
    },
  ],
});
