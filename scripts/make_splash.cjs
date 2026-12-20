// Launch screens for the Home Screen icon (owner, Dec 20: "it still turns white... once the app is saved to the home
// screen"). An iPhone opening the icon as a web app shows a launch picture, white unless the page names one for that
// exact screen size. Each picture is plain black: with the title in it, the title jumped a little when the page took
// over (the iPhone lays the picture out slightly differently; owner, Dec 20), so the page draws the title itself.
// Run: node scripts/make_splash.cjs  (writes public/splash/*.png and prints the <link> tags for index.html)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
// portrait screen sizes in CSS pixels, and pixel ratio
const SIZES = [
  [320, 568, 2], [375, 667, 2], [414, 736, 3], [375, 812, 3], [414, 896, 2], [414, 896, 3], [390, 844, 3],
  [428, 926, 3], [393, 852, 3], [430, 932, 3], [402, 874, 3], [440, 956, 3], [420, 912, 3], [360, 780, 3],
];
(async () => {
  const font = fs.readFileSync(path.join(__dirname, '../node_modules/@fontsource/limelight/files/limelight-latin-400-normal.woff2')).toString('base64');
  const b = await chromium.launch();
  const links = [];
  for (const [w, h, r] of SIZES) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: r });
    await p.setContent(`<style>@font-face{font-family:L;src:url(data:font/woff2;base64,${font})}html,body{margin:0;height:100%;background:#000}
      body{display:grid;place-items:center}p{margin:0;font:400 44px/1.1 L;color:#fff;text-align:center;letter-spacing:.5px}</style>`);
    await p.evaluate(() => document.fonts.ready);
    const name = `splash-${w * r}x${h * r}.png`;
    await p.screenshot({ path: path.join(__dirname, '../public/splash', name) });
    await p.close();
    links.push(`    <link rel="apple-touch-startup-image" href="./splash/${name}" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)" />`);
  }
  await b.close();
  console.log(links.join('\n'));
})();
