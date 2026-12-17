const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const projectDir = path.resolve(__dirname, '..');
const svgPath = path.join(projectDir, 'public', 'favicon.svg');
const buildDir = path.join(projectDir, 'build');
const publicDir = path.join(projectDir, 'public');

fs.mkdirSync(buildDir, { recursive: true });
fs.mkdirSync(publicDir, { recursive: true });

const svgContent = fs.readFileSync(svgPath, 'utf-8');

function packIcoFromPngs(entries) {
  // Standard ICO container with embedded PNG frames (supported since Windows Vista+)
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(entries.length, 4);

  const dirEntries = [];
  let offset = 6 + entries.length * 16;

  for (const { size, png } of entries) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2); // color palette
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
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

  const renderPng = async (size) => {
    const dataUrl = await win.webContents.executeJavaScript(`
      new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.getElementById('c');
          canvas.width = ${size};
          canvas.height = ${size};
          const ctx = canvas.getContext('2d');
          ctx.clearRect(0, 0, ${size}, ${size});
          ctx.drawImage(img, 0, 0, ${size}, ${size});
          resolve(canvas.toDataURL('image/png'));
        };
        img.onerror = reject;
        img.src = 'data:image/svg+xml;base64,${Buffer.from(svgContent, 'utf-8').toString('base64')}';
      })
    `);
    return Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
  };

  const png512 = await renderPng(512);
  const png192 = await renderPng(192);
  const icoSizes = [16, 24, 32, 48, 64, 128, 256];
  const icoEntries = [];
  for (const s of icoSizes) {
    icoEntries.push({ size: s, png: await renderPng(s) });
  }

  fs.writeFileSync(path.join(publicDir, 'icon-512.png'), png512);
  fs.writeFileSync(path.join(publicDir, 'icon-192.png'), png192);
  fs.writeFileSync(path.join(buildDir, 'icon.png'), png512);
  fs.writeFileSync(path.join(buildDir, 'icon.ico'), packIcoFromPngs(icoEntries));

  app.exit(0);
});
