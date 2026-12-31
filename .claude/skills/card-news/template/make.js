// Renders a card-news post to 1080 x 1350 PNGs, one per slide.
// usage (from the repo root): node .claude/skills/card-news/template/make.js <post.json> <out-dir>
// post.json: { "name": "holgabun", "slides": [ {type:"cover"|"memo"|"question", ...} ] }
// "art" paths are relative to the repo root, e.g. "public/emotion-art/light.png".
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');

(async () => {
  const [inFile, outDir] = process.argv.slice(2);
  if (!inFile || !outDir) { console.error('usage: node make.js <post.json> <out-dir>'); process.exit(1); }
  const post = JSON.parse(fs.readFileSync(inFile, 'utf8'));
  const root = path.resolve(__dirname, '../../../..');
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch();
  for (const [i, slide] of post.slides.entries()) {
    const s = { ...slide };
    if (s.art) s.art = 'file://' + path.resolve(root, s.art);
    const memo = s.type === 'memo';
    const page = await browser.newPage(memo
      ? { viewport: { width: 923, height: 1154 }, deviceScaleFactor: 1080 / 923 }
      : { viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 1 });
    await page.goto('file://' + path.join(__dirname, 'card.html') + '#' + encodeURIComponent(JSON.stringify(s)));
    if (await page.evaluate(() => window.ready)) console.warn(`slide ${i + 1}: memo text is too long, trim it`);
    const out = path.join(outDir, `${post.name}-${i + 1}.png`);
    await page.locator('#card').screenshot({ path: out });
    await page.close();
    console.log(out);
  }
  await browser.close();
})();
