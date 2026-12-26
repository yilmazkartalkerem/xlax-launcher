const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os'), net = require('net'), http = require('http'), crypto = require('crypto');
const { Client } = require('minecraft-launcher-core');

// ====== AYARLAR ======
const SUNUCU_IP = '127.0.0.2';   // arkadaşlar için DuckDNS adresini yaz
const SUNUCU_PORT = 25565;
const SURUM = '26.3';   // varsayılan sürüm
const KANAL = 'https://www.youtube.com/@Kartal-CC37';
// =====================

const KOK = path.join(app.getPath('appData'), '.xlaxcraft');
const MODS = path.join(KOK, 'mods');
const modKlasoru = () => { const db = oku(), u = db.users[db.son.toLowerCase()]; const d = path.join(MODS, (u && u.surum) || SURUM); fs.mkdirSync(d, { recursive: true }); return d; };
const DB = path.join(KOK, 'hesaplar2.json');
fs.mkdirSync(MODS, { recursive: true });
let win, mesgul = false;

const oku = () => { try { return JSON.parse(fs.readFileSync(DB, 'utf8')); } catch { return { son: '', acik: false, users: {} }; } };
const yaz = db => fs.writeFileSync(DB, JSON.stringify(db, null, 2));
const ozet = (sifre, salt) => crypto.pbkdf2Sync(sifre, salt, 200000, 32, 'sha256').toString('hex');
const profil = u => ({ nick: u.nick, cinsiyet: u.cinsiyet, ram: u.ram, surum: u.surum || SURUM, yuz: u.yuz });
function guncelle(degisim) {
  const db = oku(), u = db.users[db.son.toLowerCase()];
  if (!u) return { ok: false, hata: 'Önce giriş yap.' };
  Object.assign(u, degisim); yaz(db);
  return { ok: true, profil: profil(u) };
}
function ac(db, u) { db.son = u.nick; db.acik = true; yaz(db); return { ok: true, profil: profil(u) }; }

function durum() {
  const sayi = n => { const b = []; do { let x = n & 127; n >>>= 7; if (n) x |= 128; b.push(x); } while (n); return Buffer.from(b); };
  const paket = d => Buffer.concat([sayi(d.length), d]);
  return new Promise(coz => {
    let veri = '';
    const s = net.connect(SUNUCU_PORT, SUNUCU_IP, () => {
      const ad = Buffer.from(SUNUCU_IP), port = Buffer.alloc(2); port.writeUInt16BE(SUNUCU_PORT);
      s.write(paket(Buffer.concat([sayi(0), sayi(800), sayi(ad.length), ad, port, sayi(1)])));
      s.write(paket(sayi(0)));
    });
    const bitir = d => { s.destroy(); coz(d); };
    s.setTimeout(4000, () => bitir({ acik: false }));
    s.on('error', () => bitir({ acik: false }));
    s.on('data', d => {
      veri += d.toString('utf8');
      const m = veri.match(/"online"\s*:\s*(\d+)/);
      if (m) bitir({ acik: true, oyuncu: Number(m[1]) });
    });
  });
}

async function kanal() {
  const k = { ad: 'Kerem Kartal', avatar: '', url: KANAL, shorts: [] };
  try {
    const al = async u => (await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0', Cookie: 'SOCS=CAI' }, signal: AbortSignal.timeout(8000) })).text();
    const sayfa = await al(KANAL);
    k.avatar = (sayfa.match(/property="og:image" content="([^"]+)"/) || [])[1] || '';
    const kisalar = await al(KANAL + '/shorts');
    k.shorts = [...new Set([...kisalar.matchAll(/\/shorts\/([\w-]{11})/g)].map(m => m[1]))].slice(0, 5);
  } catch {}
  return k;
}

async function fabric(secili) {
  const al = async u => { const r = await fetch(u); if (!r.ok) throw new Error('Fabric indirilemedi.'); return r.json(); };
  const taban = `https://meta.fabricmc.net/v2/versions/loader/${secili}`;
  const liste = await al(taban);
  const surum = (liste.find(x => x.loader.stable) || liste[0]).loader.version;
  const p = await al(`${taban}/${surum}/profile/json`);
  const klasor = path.join(KOK, 'versions', p.id);
  fs.mkdirSync(klasor, { recursive: true });
  fs.writeFileSync(path.join(klasor, p.id + '.json'), JSON.stringify(p));
  return p.id;
}

const js = (ad, ...x) => win && !win.isDestroyed() && win.webContents.executeJavaScript(`window.${ad}(${x.map(v => JSON.stringify(v)).join(',')})`);

async function baslat(u) {
  try {
    js('launcherDurum', 'Hazırlanıyor', 0);
    const h = crypto.createHash('md5').update('OfflinePlayer:' + u.nick).digest();
    h[6] = (h[6] & 15) | 48; h[8] = (h[8] & 63) | 128;
    const secili = u.surum || SURUM, mods = path.join(MODS, secili);
    fs.mkdirSync(mods, { recursive: true });
    const version = { number: secili, type: 'release' };
    const modlu = fs.readdirSync(mods).some(f => f.endsWith('.jar'));
    if (modlu) version.custom = await fabric(secili);
    const l = new Client();
    let log = '';
    l.on('progress', e => js('launcherDurum', 'Dosyalar indiriliyor', e.total ? e.task / e.total : -1));
    l.on('debug', m => { log += m + '\n'; });
    l.on('data', m => { log += m; if (log.length > 200000) log = log.slice(-100000); });
    l.on('close', kod => {
      fs.writeFileSync(path.join(KOK, 'launcher-log.txt'), log);
      mesgul = false;
      if (kod) js('launcherBitti', false, 'Oyun hata verdi. launcher-log.txt dosyasına bak.');
    });
    const surec = await l.launch({
      authorization: { access_token: '0', client_token: '0', uuid: h.toString('hex'), name: u.nick, user_properties: '{}' },
      root: KOK, version, customArgs: modlu ? [`-Dfabric.modsFolder=${mods}`] : [], memory: { max: u.ram + 'G', min: '1G' },
      quickPlay: { type: 'multiplayer', identifier: `${SUNUCU_IP}:${SUNUCU_PORT}` },
    });
    if (!surec) { fs.writeFileSync(path.join(KOK, 'launcher-log.txt'), log); throw new Error('Oyun açılamadı. Java 25 kurulu mu?'); }
    js('launcherBitti', true, 'Oyun açılıyor');
  } catch (e) { mesgul = false; js('launcherBitti', false, e.message); }
}

const api = {
  pencere_kucult: () => win.minimize(),
  pencere_tam_ekran: () => win.setFullScreen(!win.isFullScreen()),
  pencere_kapat: () => win.close(),
  son_kullanici: () => oku().son,
  oturum: () => { const db = oku(), u = db.users[db.son.toLowerCase()]; return db.acik && u ? profil(u) : null; },
  giris_yap: (nick, sifre) => {
    const db = oku(), u = db.users[String(nick).trim().toLowerCase()];
    return u && ozet(sifre, u.salt) === u.hash ? ac(db, u) : { ok: false, hata: 'Kullanıcı adı veya şifre yanlış.' };
  },
  kayit_ol: (nick, sifre, cinsiyet) => {
    nick = String(nick).trim();
    const db = oku();
    if (!/^[A-Za-z0-9_]{3,16}$/.test(nick)) return { ok: false, hata: 'Ad 3-16 karakter olmalı; harf, rakam ve _.' };
    if (sifre.length < 4) return { ok: false, hata: 'Şifre en az 4 karakter olmalı.' };
    if (db.users[nick.toLowerCase()]) return { ok: false, hata: 'Bu kullanıcı adı zaten alınmış.' };
    const salt = crypto.randomBytes(16).toString('hex');
    const u = db.users[nick.toLowerCase()] = { nick, salt, hash: ozet(sifre, salt), cinsiyet, ram: '3', yuz: '' };
    return ac(db, u);
  },
  cikis_yap: () => { const db = oku(); db.acik = false; yaz(db); },
  kanal_bilgisi: kanal,
  sunucu_durumu: durum,
  url_ac: u => /^https:\/\//.test(u) && shell.openExternal(u),
  skin_kaydet: (png, yuz) => { fs.writeFileSync(path.join(KOK, 'skin.png'), Buffer.from(png, 'base64')); return guncelle({ yuz }); },
  skin_kaldir: () => guncelle({ yuz: '' }),
  cinsiyet_kaydet: cinsiyet => guncelle({ cinsiyet }),
  ram_kaydet: ram => guncelle({ ram }),
  klasor_ac: () => shell.openPath(KOK),
  mods_ac: () => shell.openPath(modKlasoru()),
  surum_kaydet: surum => /^[\d.]+$/.test(surum) ? guncelle({ surum }) : { ok: false },
  surumler: async () => {
    try {
      const r = await fetch('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json', { signal: AbortSignal.timeout(8000) });
      const hepsi = (await r.json()).versions.filter(v => v.type === 'release').map(v => v.id);
      return hepsi.slice(0, hepsi.indexOf('1.21') + 1);
    } catch { return [SURUM]; }
  },
  mod_ekle: async () => {
    const r = await dialog.showOpenDialog(win, { filters: [{ name: 'Mod', extensions: ['jar'] }], properties: ['openFile', 'multiSelections'] });
    r.filePaths.forEach(f => fs.copyFileSync(f, path.join(modKlasoru(), path.basename(f))));
    return r.filePaths.length;
  },
  oyna: () => {
    const db = oku(), u = db.users[db.son.toLowerCase()];
    if (mesgul || !u) return { ok: false, hata: 'Oyun zaten açık ya da giriş yapılmadı.' };
    mesgul = true; setTimeout(() => baslat(u), 100);
    return { ok: true };
  },
};
ipcMain.handle('xlax', (_e, ad, x) => api[ad](...x));

app.setAppUserModelId('xlax-launcher');
app.whenReady().then(() => {
  const dizin = path.join(__dirname, 'renderer');
  const sunucu = http.createServer((q, r) => {
    const logo = q.url === '/logo.png';
    r.setHeader('Content-Type', logo ? 'image/png' : 'text/html; charset=utf-8');
    r.end(fs.readFileSync(path.join(dizin, logo ? 'logo.png' : 'index.html')));
  });
  sunucu.listen(0, '127.0.0.1', () => {
    win = new BrowserWindow({ width: 1180, height: 780, minWidth: 960, minHeight: 660, frame: false, icon: path.join(dizin, 'icon.ico'), backgroundColor: '#07080b',
      webPreferences: { preload: path.join(__dirname, 'preload.js') } });
    win.loadURL(`http://127.0.0.1:${sunucu.address().port}/`);
  });
});
app.on('window-all-closed', () => app.quit());
