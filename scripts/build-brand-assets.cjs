// Dev only: NODE_PATH must include sharp and @napi-rs/canvas.
// Reuses the app's actual motif renderer; no new artwork or network is needed at launch.
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { createCanvas } = require('@napi-rs/canvas');
const { renderPattern } = require('../qianwen-decode/utils/pattern-renderer');
const { patterns } = require('../qianwen-decode/data/patterns');
const root = path.resolve(__dirname, '../qianwen-decode/assets');
const selected = [
  ['butterfly', 'qw_mx_001'],
  ['flower', 'qw_mx_012'],
  ['sun', 'qw_lr_003'],
  ['fish', 'qw_mx_006'],
  ['leaf', 'qw_mx_010'],
  ['silver', 'qw_yq_009'],
];

(async function () {
  fs.mkdirSync(path.join(root, 'launch'), { recursive: true });
  const svg = fs.readFileSync(path.join(root, 'brand/logo.svg'), 'utf8');
  for (const [name, color] of [['ivory', '#F5F1E8'], ['indigo', '#1B365D']]) {
    await sharp(Buffer.from(svg.replaceAll('#F5F1E8', color)))
      .resize(640, 640).png({ palette: true }).toFile(path.join(root, 'brand/logo-' + name + '.png'));
  }
  for (const [name, id] of selected) {
    const pattern = patterns.find(p => p.id === id);
    const canvas = createCanvas(480, 480);
    renderPattern(canvas.getContext('2d'), 480, {
      motif: pattern.motif, craft: pattern.craft, palette: pattern.palette,
      params: pattern.render_params, bg: 'none', darkStage: true, showFrame: false,
    });
    // An off-white silhouette provides a fine cut-paper edge around the original motif.
    const silhouette = createCanvas(480, 480);
    const rim = silhouette.getContext('2d');
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
      rim.drawImage(canvas, Math.cos(a) * 2.1, Math.sin(a) * 2.1);
    }
    rim.globalCompositeOperation = 'source-in';
    rim.fillStyle = '#ECE2CB';
    rim.fillRect(0, 0, 480, 480);
    rim.globalCompositeOperation = 'source-over';
    rim.drawImage(canvas, 0, 0);
    await sharp(silhouette.toBuffer('image/png')).resize(400, 400)
      .png({ palette: true, quality: 90 }).toFile(path.join(root, 'launch/' + name + '.png'));
  }
  const files = [...fs.readdirSync(path.join(root, 'brand')).filter(n => n.endsWith('.png')).map(n => 'brand/' + n),
    ...selected.map(([n]) => 'launch/' + n + '.png')];
  console.log('Built ' + files.length + ' local assets, ' + Math.round(files.reduce((n, f) => n + fs.statSync(path.join(root, f)).size, 0) / 1024) + ' KB.');
})().catch(err => { console.error(err); process.exitCode = 1; });
