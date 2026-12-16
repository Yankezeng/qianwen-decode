// NODE_PATH must include sharp. Original photography remains in ../蜡染照片.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const sharp = require('sharp');
const root = path.resolve(__dirname, '..');
const source = path.join(root, '蜡染照片');
const target = path.join(root, 'qianwen-decode/assets/discover');

(async function () {
  fs.mkdirSync(target, { recursive: true });
  const seen = new Set();
  const slides = [];
  const files = fs.readdirSync(source).filter(n => /\.jpe?g$/i.test(n)).sort();
  // Start with the close-up of blue batik rather than an exhibition label.
  files.sort((a, b) => Number(b === 'VCG211284431959.jpg') - Number(a === 'VCG211284431959.jpg'));
  for (const file of files) {
    const bytes = fs.readFileSync(path.join(source, file));
    const hash = crypto.createHash('sha256').update(bytes).digest('hex');
    if (seen.has(hash)) continue;
    seen.add(hash);
    const id = path.basename(file, path.extname(file)).replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase();
    const filename = id + '.jpg';
    await sharp(bytes).rotate().resize({ width: 750, height: 750, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 62, mozjpeg: true }).toFile(path.join(target, filename));
    slides.push({ id, src: '/assets/discover/' + filename, source: file });
  }
  fs.writeFileSync(path.join(root, 'qianwen-decode/data/discover-photos.js'),
    '// Local photographs supplied for the discovery carousel. Rebuild with scripts/build-discover-photos.cjs.\n' +
    'module.exports = ' + JSON.stringify(slides, null, 2) + ';\n');
  const total = slides.reduce((n, item) => n + fs.statSync(path.join(target, path.basename(item.src))).size, 0);
  console.log('Prepared ' + slides.length + ' unique photographs, ' + Math.round(total / 1024) + ' KB.');
})().catch(error => { console.error(error); process.exitCode = 1; });
