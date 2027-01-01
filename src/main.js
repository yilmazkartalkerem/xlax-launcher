const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs');
const https = require('https');
const { execFile } = require('child_process');
const net = require('net');
const { Client } = require('minecraft-launcher-core');
const { Auth } = require('msmc');
const AdmZip = require('adm-zip');
const tar = require('tar');

// ====== XLAX AYARLARI ======
const SUNUCU_IP = 'xlax.duckdns.org'; // <-- kendi DuckDNS adresini buraya yaz
const SUNUCU_PORT = '25565';
const MC_SURUMU = '26.3';
const SITE_URL = 'https://claude.ai/artifact/BnMdJtEt9u2pMDLXFcHru2';
const INSTAGRAM_URL = 'https://www.instagram.com/xlax_mc/?hl=tr';
// ============================

const XLAX_DIR = path.join(os.homedir(), '.xlaxcraft');
const MODS_DIR = path.join(XLAX_DIR, 'mods');
const AUTH_FILE = path.join(XLAX_DIR, 'auth.json');
const CONFIG_PATH = path.join(XLAX_DIR, 'config.json');

for (const d of [XLAX_DIR, MODS_DIR]) if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });

function loadConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8')); } catch { return { maxRam: 4, selectedModPath: null }; }
}
function saveConfig(cfg) { fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2)); }

let win;
const launcher = new Client();

function createWindow() {
  win = new BrowserWindow({
    width: 1040, height: 680, resizable: false, backgroundColor: '#161616', frame: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}
app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

ipcMain.handle('xlax:winMinimize', () => win.minimize());
ipcMain.handle('xlax:winClose', () => win.close());

ipcMain.handle('xlax:serverStatus', () => {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let done = false;
    socket.setTimeout(2500);
    socket.once('connect', () => { done = true; socket.destroy(); resolve(true); });
    socket.once('timeout', () => { if (!done) { socket.destroy(); resolve(false); } });
    socket.once('error', () => { if (!done) resolve(false); });
    socket.connect(Number(SUNUCU_PORT), SUNUCU_IP);
  });
});

ipcMain.handle('xlax:login', async () => {
  const authManager = new Auth('select_account');
  const xboxManager = await authManager.launch('electron');
  fs.writeFileSync(AUTH_FILE, xboxManager.save());
  const token = await xboxManager.getMinecraft();
  return mapToken(token);
});

ipcMain.handle('xlax:tryAutoLogin', async () => {
  if (!fs.existsSync(AUTH_FILE)) return null;
  try {
    const saved = JSON.parse(fs.readFileSync(AUTH_FILE, 'utf-8'));
    const authManager = new Auth('select_account');
    const xboxManager = await authManager.refresh(saved);
    fs.writeFileSync(AUTH_FILE, xboxManager.save());
    const token = await xboxManager.getMinecraft();
    return mapToken(token);
  } catch (e) {
    try { fs.unlinkSync(AUTH_FILE); } catch {}
    return null;
  }
});

ipcMain.handle('xlax:logout', () => { try { fs.unlinkSync(AUTH_FILE); } catch {} });

function mapToken(token) {
  return { name: token.mclc().name, uuid: token.mclc().uuid, accessToken: token.mclc().access_token, meta: token.mclc().meta };
}

ipcMain.handle('xlax:selectMod', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: 'Mod seç (.jar)',
    filters: [{ name: 'Fabric Mod', extensions: ['jar'] }],
    properties: ['openFile'],
  });
  if (res.canceled || !res.filePaths[0]) return loadConfig();
  const cfg = loadConfig();
  cfg.selectedModPath = res.filePaths[0];
  saveConfig(cfg);
  return cfg;
});
ipcMain.handle('xlax:clearMod', () => { const cfg = loadConfig(); cfg.selectedModPath = null; saveConfig(cfg); return cfg; });
ipcMain.handle('xlax:getSettings', () => loadConfig());
ipcMain.handle('xlax:setMaxRam', (e, gb) => { const cfg = loadConfig(); cfg.maxRam = gb; saveConfig(cfg); return cfg; });

ipcMain.handle('xlax:openModsFolder', () => {
  if (!fs.existsSync(MODS_DIR)) fs.mkdirSync(MODS_DIR, { recursive: true });
  shell.openPath(MODS_DIR);
});

ipcMain.handle('xlax:openSite', () => { shell.openExternal(SITE_URL); });
ipcMain.handle('xlax:openInsta', () => { shell.openExternal(INSTAGRAM_URL); });

function httpGetJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'XlaxLauncher' } }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}
function downloadFile(url, dest) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return downloadFile(res.headers.location, dest).then(resolve, reject);
      }
      res.pipe(file);
      file.on('finish', () => file.close(resolve));
    }).on('error', reject);
  });
}

const JRE_DIR = path.join(XLAX_DIR, 'jre25');
function adoptiumOS() { return process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'mac' : 'linux'; }
function adoptiumArch() { return process.arch === 'arm64' ? 'aarch64' : 'x64'; }

async function ensureJava25() {
  const javaBin = process.platform === 'win32' ? path.join(JRE_DIR, 'bin', 'java.exe') : path.join(JRE_DIR, 'bin', 'java');
  if (fs.existsSync(javaBin)) return javaBin;

  win.webContents.send('xlax:progress', { type: 'java', task: 'Java 25 indiriliyor (bir kerelik, birkaç dakika sürebilir)...' });
  const osName = adoptiumOS();
  const arch = adoptiumArch();
  const isZip = osName === 'windows';
  const url = `https://api.adoptium.net/v3/binary/latest/25/ga/${osName}/${arch}/jre/hotspot/normal/eclipse`;
  const archivePath = path.join(XLAX_DIR, `jre25.${isZip ? 'zip' : 'tar.gz'}`);
  await downloadFile(url, archivePath);

  const tmpDir = path.join(XLAX_DIR, 'jre25_tmp');
  if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.mkdirSync(tmpDir, { recursive: true });

  if (isZip) {
    new AdmZip(archivePath).extractAllTo(tmpDir, true);
  } else {
    await tar.x({ file: archivePath, cwd: tmpDir });
  }
  const inner = fs.readdirSync(tmpDir)[0];
  if (fs.existsSync(JRE_DIR)) fs.rmSync(JRE_DIR, { recursive: true, force: true });
  fs.renameSync(path.join(tmpDir, inner), JRE_DIR);
  fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.unlinkSync(archivePath);
  return javaBin;
}

const FABRIC_INSTALLER_VER = '1.0.1';
async function ensureFabricInstalled(mcVersion, javaBin) {
  const loaders = await httpGetJson(`https://meta.fabricmc.net/v2/versions/loader/${mcVersion}`);
  if (!loaders || !loaders.length) throw new Error('Bu Minecraft sürümü için Fabric loader bulunamadı: ' + mcVersion);
  const loaderVer = loaders[0].loader.version;
  const profileName = `fabric-loader-${loaderVer}-${mcVersion}`;
  const profileDir = path.join(XLAX_DIR, 'versions', profileName);
  if (fs.existsSync(profileDir)) return profileName;

  const installerPath = path.join(XLAX_DIR, `fabric-installer-${FABRIC_INSTALLER_VER}.jar`);
  if (!fs.existsSync(installerPath)) {
    await downloadFile(
      `https://maven.fabricmc.net/net/fabricmc/fabric-installer/${FABRIC_INSTALLER_VER}/fabric-installer-${FABRIC_INSTALLER_VER}.jar`,
      installerPath
    );
  }
  await new Promise((resolve, reject) => {
    execFile(javaBin, ['-jar', installerPath, 'client', '-dir', XLAX_DIR, '-mcversion', mcVersion, '-loader', loaderVer, '-noprofile'],
      (err, stdout, stderr) => {
        if (err) return reject(new Error('Fabric kurulamadı. Java kurulu mu kontrol et.\n' + stderr));
        resolve();
      });
  });
  return profileName;
}

ipcMain.handle('xlax:play', async (event, authData) => {
  const cfg = loadConfig();
  const javaBin = await ensureJava25();
  const opts = {
    authorization: authData,
    root: XLAX_DIR,
    version: { number: MC_SURUMU, type: 'release' },
    memory: { max: `${cfg.maxRam || 4}G`, min: '2G' },
    javaPath: javaBin,
    quickPlay: { type: 'multiplayer', identifier: `${SUNUCU_IP}:${SUNUCU_PORT}` },
  };

  if (cfg.selectedModPath && fs.existsSync(cfg.selectedModPath)) {
    win.webContents.send('xlax:progress', { type: 'fabric', task: 'Fabric hazırlanıyor...' });
    const profileName = await ensureFabricInstalled(MC_SURUMU, javaBin);
    opts.version.custom = profileName;
    const destJar = path.join(MODS_DIR, path.basename(cfg.selectedModPath));
    fs.copyFileSync(cfg.selectedModPath, destJar);
  }

  launcher.on('progress', (e) => win.webContents.send('xlax:progress', { type: e.type, task: e.task, total: e.total }));
  launcher.on('close', () => win.webContents.send('xlax:closed'));
  await launcher.launch(opts);
  return { ok: true };
});
