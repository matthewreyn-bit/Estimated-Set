import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { fanGreyUrl } from './src/curtain.js';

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
        html = html.replace('/*pre-fans*/', fanGreyUrl());
        return html.replace('/*title-font*/', `@font-face { font-family: 'Limelight'; font-display: block; src: url(data:font/woff2;base64,${font}) format('woff2'); }`);
      } },
    },
    {
      // Nothing waits for the stylesheet (owner, Dec 20: "the white page before the graphic loads"): a stylesheet
      // link in the head keeps Safari from painting anything, the title on black included, until it has downloaded,
      // and every new build has a new one. Loaded as 'print' and switched on when it arrives, it blocks nothing;
      // #pre covers the page meanwhile and main.js waits for it before uncovering the app (cssReady).
      name: 'stylesheet-not-blocking',
      apply: 'build',
      transformIndexHtml: { order: 'post', handler(html) {
        return html.replace(/<link rel="stylesheet"([^>]*?)>/g, `<link rel="stylesheet"$1 media="print" onload="this.media='all'">`);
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
