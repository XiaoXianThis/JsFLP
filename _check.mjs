import fs from 'fs';
try {
  const r = await fetch('https://registry.npmjs.org/jsflp');
  const d = await r.json();
  fs.writeFileSync('_npm_check.txt', JSON.stringify(d['dist-tags'] || 'NOT_FOUND'));
} catch (e) {
  fs.writeFileSync('_npm_check.txt', 'Error: ' + e.message);
}
