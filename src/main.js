const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs');
const https = require('https');
const { Client } = require('minecraft-launcher-core');
const { Auth } = require('msmc');

// ====== XLAX AYARLARI ======
const SUNUCU_IP = 'Xlax.aternos.me';
const SUNUCU_PORT = '56956';
const MC_SURUMU = '1.21.11';
const SITE_URL = 'https://claude.ai/artifact/BnMdJtEt9u2pMDLXFcHru2'; // kendi gerçek domain'in hazır olunca burayı değiştir
// ============================

const XLAX_DIR = path.join(os.homedir(), '.xlaxcraft');
if (!fs.existsSync(XLAX_DIR)) fs.mkdirSync(XLAX_DIR, { recursive: true });

const CONFIG_PATH = path.join(XLAX_DIR, 'config.json');
function loadConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8')); } catch { return { maxRam: 4 }; }
}
function saveConfig(cfg) { fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2)); }

let win;
const launcher = new Client();

function createWindow() {
  win = new BrowserWindow({
    width: 1040,
    height: 680,
    resizable: false,
    backgroundColor: '#161616',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
    },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

// ---------- Microsoft girişi ----------
ipcMain.handle('xlax:login', async () => {
  const authManager = new Auth('select_account');
  const xboxManager = await authManager.launch('electron');
  const token = await xboxManager.getMinecraft();
  return {
    name: token.mclc().name,
    uuid: token.mclc().uuid,
    accessToken: token.mclc().access_token,
    meta: token.mclc().meta,
  };
});

// ---------- Minecraft'ı indir/başlat, Xlax'a bağlan ----------
ipcMain.handle('xlax:play', async (event, authData) => {
  const cfg = loadConfig();
  const opts = {
    authorization: authData,
    root: XLAX_DIR,
    version: { number: MC_SURUMU, type: 'release' },
    memory: { max: `${cfg.maxRam || 4}G`, min: '2G' },
    quickPlay: { type: 'multiplayer', identifier: `${SUNUCU_IP}:${SUNUCU_PORT}` },
  };
  launcher.on('progress', (e) => win.webContents.send('xlax:progress', { type: e.type, task: e.task, total: e.total }));
  launcher.on('close', () => win.webContents.send('xlax:closed'));
  await launcher.launch(opts);
  return { ok: true };
});

// ---------- Siteyi tarayıcıda aç ----------
ipcMain.handle('xlax:openSite', () => { shell.openExternal(SITE_URL); });

// ---------- Ayarlar: RAM miktarı ----------
ipcMain.handle('xlax:getSettings', () => loadConfig());
ipcMain.handle('xlax:setMaxRam', (event, gb) => { const cfg = loadConfig(); cfg.maxRam = gb; saveConfig(cfg); return cfg; });

// ---------- Görünüm: resmi Mojang skin değiştirme ----------
// authData: giriş sırasında alınan accessToken. filePath: 64x64 PNG skin dosyası.
ipcMain.handle('xlax:uploadSkin', async (event, { accessToken, filePath, variant }) => {
  return new Promise((resolve, reject) => {
    const fileData = fs.readFileSync(filePath);
    const boundary = '----xlaxBoundary' + Date.now();
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="variant"\r\n\r\n${variant || 'classic'}\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="skin.png"\r\nContent-Type: image/png\r\n\r\n`),
      fileData,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const reqOpts = {
      hostname: 'api.minecraftservices.com',
      path: '/minecraft/profile/skins',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': body.length,
      },
    };
    const req = https.request(reqOpts, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve({ ok: true });
        else reject(new Error(`Mojang API hatası (${res.statusCode}): ${data}`));
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
});
