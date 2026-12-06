// Makes the link preview card (the picture and text that show when someone
// pastes the page link into a text, Facebook, Slack, etc.).
//   node tools/make-preview.mjs
// 1. Renders img/preview.jpg (1200x630) from config/team.json in the site's
//    design system: tinted ice, navy/blue, silver, the original tape mark.
//    No school logos, mascot art, player names or photos: the card is a
//    picture that gets copied around, so it carries nothing about a player.
// 2. Rewrites the <!-- preview:start --> ... <!-- preview:end --> block in
//    index.html, because link previewers read the raw HTML and never run JS.
// Re-run it when the team, season or site address changes.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const root = new URL('../', import.meta.url);
const cfg = JSON.parse(readFileSync(new URL('config/team.json', root)));
const SITE = (cfg.site_url || 'https://checkthetape.github.io/').replace(/\/?$/, '/');
const { primary, deep, silver } = cfg.colors;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const season = cfg.season.replace('-', '–');
const title = `${cfg.display_name} · Check The Tape`;
const desc = `Unofficial fan page for the ${season} season: standings, schedule, results, highlights and news in one link.`;
const alt = `Check The Tape: ${cfg.display_name}, ${season}. Standings, schedule, results and news. Unofficial fan page.`;

// ---------- 1. Image ----------
const ice = readFileSync(new URL('img/ice/hero-wide.webp', root)).toString('base64');
const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  tape: '<circle cx="10" cy="11" r="7.5"/><circle cx="10" cy="11" r="2.8"/><path d="M10 18.5h11.5"/>',
  standings: '<path d="M3 20.5h18M5.5 20.5V14h4v6.5M10 20.5V8h4v12.5M14.5 20.5V11h4v9.5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  score: '<rect x="2.5" y="4.5" width="19" height="13" rx="2.5"/><rect x="5.5" y="8" width="4.5" height="6" rx="1"/><rect x="14" y="8" width="4.5" height="6" rx="1"/><path d="M12 9.5v.01M12 12.5v.01M7 17.5V21M17 17.5V21"/>',
  news: '<path d="M4 4.5h13v14a2.5 2.5 0 0 0 2.5 2.5h-13A2.5 2.5 0 0 1 4 18.5z"/><path d="M17 8.5h3.5v10a2.5 2.5 0 0 1-2.5 2.5M7.5 8.5h6M7.5 12h6M7.5 15.5h4"/>',
};

const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Saira+Condensed:wght@700;800&family=Inter:wght@600;700&display=block" rel="stylesheet">
<style>
:root{--blue:${primary};--navy:${deep};--silver:${silver};--metal:linear-gradient(135deg,#f4f6f9 0%,${silver} 55%,#9aa5b4 100%)}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;overflow:hidden;font-family:Inter,sans-serif;color:#fff;
  background:linear-gradient(100deg,rgb(7 18 43/.55) 0%,rgb(7 18 43/.15) 62%,rgb(7 18 43/0) 100%),url(data:image/webp;base64,${ice}) center/cover,var(--navy);
  position:relative}
body::after{content:"";position:absolute;left:0;right:0;bottom:0;height:10px;background:var(--metal)}
svg{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.mark{position:absolute;right:-70px;top:70px;width:520px;height:520px;color:var(--silver);opacity:.16;stroke-width:1.3}
.wrap{position:absolute;inset:56px 72px 66px}
.top{display:flex;justify-content:space-between;align-items:center}
.brand{display:flex;align-items:center;gap:14px;font:800 38px/1 "Saira Condensed";letter-spacing:.06em;text-transform:uppercase;color:var(--silver)}
.brand svg{width:50px;height:50px;stroke-width:2.2}
.chip{background:var(--metal);color:var(--navy);font:700 19px/1 Inter;letter-spacing:.08em;text-transform:uppercase;padding:11px 20px;border-radius:999px}
h1{margin-top:58px;font:800 104px/.94 "Saira Condensed";letter-spacing:-.005em;max-width:1000px;text-wrap:balance;text-shadow:0 2px 18px rgb(7 18 43/.45)}
.season{margin-top:18px;font:700 34px/1 "Saira Condensed";letter-spacing:.05em;text-transform:uppercase;color:var(--silver)}
.rows{position:absolute;left:0;right:0;bottom:0;display:flex;gap:14px}
.row{display:flex;align-items:center;gap:12px;padding:14px 22px;border-radius:12px;background:rgb(0 0 0/.3);border:1.5px solid color-mix(in srgb,var(--silver) 50%,transparent);font:600 25px/1 Inter}
.row svg{width:30px;height:30px;color:var(--silver)}
</style></head><body>
<div class="mark">${icon(I.tape)}</div>
<div class="wrap">
  <div class="top"><div class="brand">${icon(I.tape)}Check The Tape</div><div class="chip">Unofficial fan page</div></div>
  <h1>${esc(cfg.display_name).replace(esc(cfg.short_name), esc(cfg.short_name).replace(/ /g, '&nbsp;'))}</h1>
  <div class="season">${esc(season)} season</div>
  <div class="rows">
    <div class="row">${icon(I.standings)}Standings</div>
    <div class="row">${icon(I.calendar)}Schedule</div>
    <div class="row">${icon(I.score)}Results</div>
    <div class="row">${icon(I.news)}News</div>
  </div>
</div></body></html>`;

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: new URL('img/preview.jpg', root).pathname, type: 'jpeg', quality: 86 });
await browser.close();

// ---------- 2. Tags ----------
const tags = `<!-- preview:start (made by tools/make-preview.mjs from config/team.json; edit there, not here) -->
<meta property="og:type" content="website">
<meta property="og:site_name" content="Check The Tape">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}">
<meta property="og:image" content="${SITE}img/preview.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${SITE}img/preview.jpg">
<meta name="twitter:image:alt" content="${esc(alt)}">
<!-- preview:end -->`;
const idxUrl = new URL('index.html', root);
let idx = readFileSync(idxUrl, 'utf8');
const re = /<!-- preview:start[\s\S]*?<!-- preview:end -->/;
idx = re.test(idx) ? idx.replace(re, tags) : idx.replace(/(<meta name="theme-color"[^>]*>\n)/, `$1${tags}\n`);
writeFileSync(idxUrl, idx);
console.log('Wrote img/preview.jpg and the preview tags in index.html');
