const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const projectDir = path.resolve(__dirname, '..');
const svgPath = path.join(projectDir, 'public', 'favicon.svg');
const buildDir = path.join(projectDir, 'build');
const androidResDir = path.join(projectDir, 'android', 'app', 'src', 'main', 'res');

fs.mkdirSync(buildDir, { recursive: true });

const svgContent = fs.readFileSync(svgPath, 'utf-8');
// Foreground-only SVG (cards without outer rounded tile) for crisp Android Adaptive Icons
const fgSvgContent = `<svg width="512" height="512" viewBox="0 0 128 128" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect x="31" y="25" width="66" height="78" rx="14" transform="rotate(-6 64 64)" fill="#BBD5D4"/>
  <rect x="33" y="26" width="66" height="78" rx="14" fill="#FFFFFF" stroke="#D1E1E1" stroke-width="1.5"/>
  <rect x="44" y="42" width="26" height="7" rx="3.5" fill="#3B7478"/>
  <rect x="44" y="58" width="44" height="5" rx="2.5" fill="#89A8AA"/>
  <rect x="44" y="70" width="38" height="5" rx="2.5" fill="#B5CBCB"/>
  <rect x="44" y="82" width="28" height="5" rx="2.5" fill="#D2E0E0"/>
  <path d="M81 26H91V45L86 41L81 45V26Z" fill="#4E8A6E"/>
</svg>`;

function packIcoFromPngs(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);

  const dirEntries = [];
  let offset = 6 + entries.length * 16;

  for (const { size, png } of entries) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.png)]);
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 512,
    height: 512,
    show: false,
    webPreferences: {
      offscreen: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const html = `<!doctype html><html><body style="margin:0;background:transparent;"><canvas id="c"></canvas></body></html>`;
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));

  const renderPng = async (svgText, size, insetRatio = 0, roundClip = false) => {
    const b64 = Buffer.from(svgText, 'utf-8').toString('base64');
    const dataUrl = await win.webContents.executeJavaScript(`
      new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.getElementById('c');
          canvas.width = ${size};
          canvas.height = ${size};
          const ctx = canvas.getContext('2d');
          ctx.clearRect(0, 0, ${size}, ${size});
          if (${roundClip}) {
            ctx.beginPath();
            ctx.arc(${size / 2}, ${size / 2}, ${size / 2}, 0, Math.PI * 2);
            ctx.closePath();
            ctx.clip();
          }
          const pad = Math.round(${size} * ${insetRatio});
          ctx.drawImage(img, pad, pad, ${size} - pad * 2, ${size} - pad * 2);
          resolve(canvas.toDataURL('image/png'));
        };
        img.onerror = reject;
        img.src = 'data:image/svg+xml;base64,${b64}';
      })
    `);
    return Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
  };

  // 1. Windows desktop icons
  const png512 = await renderPng(svgContent, 512);
  const icoSizes = [16, 24, 32, 48, 64, 128, 256];
  const icoEntries = [];
  for (const s of icoSizes) {
    icoEntries.push({ size: s, png: await renderPng(svgContent, s) });
  }
  fs.writeFileSync(path.join(buildDir, 'icon.png'), png512);
  fs.writeFileSync(path.join(buildDir, 'icon.ico'), packIcoFromPngs(icoEntries));

  // 2. Android mipmap launcher icons (adaptive + legacy)
  if (fs.existsSync(androidResDir)) {
    const densities = [
      { name: 'mdpi', legacy: 48, fg: 108 },
      { name: 'hdpi', legacy: 72, fg: 162 },
      { name: 'xhdpi', legacy: 96, fg: 216 },
      { name: 'xxhdpi', legacy: 144, fg: 324 },
      { name: 'xxxhdpi', legacy: 192, fg: 432 },
    ];
    for (const d of densities) {
      const dir = path.join(androidResDir, `mipmap-${d.name}`);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'ic_launcher.png'), await renderPng(svgContent, d.legacy));
      fs.writeFileSync(
        path.join(dir, 'ic_launcher_round.png'),
        await renderPng(svgContent, d.legacy, 0, true)
      );
      // 16% inset ensures cards sit safely inside Android adaptive icon safe zone
      fs.writeFileSync(
        path.join(dir, 'ic_launcher_foreground.png'),
        await renderPng(fgSvgContent, d.fg, 0.16)
      );
    }
  }

  app.exit(0);
});
