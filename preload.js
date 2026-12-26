const { contextBridge, ipcRenderer } = require('electron');
const adlar = ['pencere_kucult','pencere_tam_ekran','pencere_kapat','giris_yap','kayit_ol','cikis_yap','son_kullanici','oturum',
  'kanal_bilgisi','url_ac','sunucu_durumu','skin_kaydet','skin_kaldir','cinsiyet_kaydet','ram_kaydet','klasor_ac','mod_ekle','mods_ac','oyna','surumler','surum_kaydet'];
contextBridge.exposeInMainWorld('pywebview', {
  api: Object.fromEntries(adlar.map(a => [a, (...x) => ipcRenderer.invoke('xlax', a, x)])),
});
