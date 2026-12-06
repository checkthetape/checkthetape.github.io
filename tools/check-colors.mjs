// Checks the team colours in config/team.json against the contrast targets in
// the build spec ("Design system"). Run: node tools/check-colors.mjs
// Target is 7:1 for text the page puts on or next to team colours (WCAG AAA,
// chosen for phones read in glare outside a rink), 4.5:1 as the hard floor.
import { readFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync(new URL('../config/team.json', import.meta.url)));
const { primary, deep, silver } = cfg.colors;

const lum = (hex) => {
  const c = hex.replace('#', '').match(/../g).map((x) => parseInt(x, 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

const checks = [
  ['Links and buttons: primary on white', primary, '#ffffff'],
  ['Button text: white on primary', '#ffffff', primary],
  ['Header text: white on deep', '#ffffff', deep],
  ['Header labels: silver on deep', silver, deep],
  ['Header labels: silver on primary (top of gradient)', silver, primary],
  ['Silver chips and badges: deep on silver', deep, silver],
];
let failed = false;
for (const [name, fg, bg] of checks) {
  const r = ratio(fg, bg);
  const verdict = r >= 7 ? 'pass (7:1)' : r >= 4.5 ? 'OK, below 7:1 target' : 'FAIL';
  if (r < 4.5) failed = true;
  console.log(`${r.toFixed(2).padStart(6)}  ${verdict.padEnd(22)} ${name}`);
}
console.log(`\nSilver on white: ${ratio(silver, '#ffffff').toFixed(2)}. Silver is never used for text on white.`);
process.exit(failed ? 1 : 0);
