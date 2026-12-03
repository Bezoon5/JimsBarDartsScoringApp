// Checks that every inline <script> in the HTML pages, and sw.js, parses as JavaScript.
// A syntax error in index.html would stop the whole app loading, so this runs first in CI.
// tv.html is kept to old-style JavaScript (ES5) on purpose, because TV browsers (Hisense VIDAA,
// older Samsung and LG sets) can be years behind; newer syntax there would blank the TV page.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
let failed = false;
const check = (code, where) => {
  try { new vm.Script(code, { filename: where }); }
  catch (e) { failed = true; console.error(`${where}: ${e.message}`); }
};
for (const f of ['index.html', 'tv.html']) {
  const html = fs.readFileSync(path.join(root, f), 'utf8');
  const re = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/g;
  let m, i = 0;
  while ((m = re.exec(html))) {
    i++;
    if (/\ssrc=/.test(m[1] || '')) continue;
    check(m[2], `${f} script ${i}`);
    if (f === 'tv.html') {
      const modern = m[2].match(/=>|`|\blet\s|\bconst\s|\?\.|\?\?|catch\s*\{|\bclass\s+[A-Z]|\.\.\.[A-Za-z_$[]/);
      if (modern) { failed = true; console.error(`tv.html script ${i}: newer JavaScript "${modern[0]}" would break old TV browsers`); }
    }
  }
}
check(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), 'sw.js');
if (failed) process.exit(1);
console.log('All scripts parse.');
