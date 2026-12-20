// Firebase bağlantı bilgileri. Bunlar gizli değildir, her web uygulamasında açıkça durur.
// Verileri koruyan şey firestore.rules dosyasındaki kurallardır.
// firebaseConfig null kaldığı sürece uygulama "deneme modunda" çalışır (veriler sadece o telefonda).
export const firebaseConfig = null;
/* Örnek:
export const firebaseConfig = {
  apiKey: "...",
  authDomain: "red-deers-xxxx.firebaseapp.com",
  projectId: "red-deers-xxxx",
  storageBucket: "red-deers-xxxx.firebasestorage.app",
  messagingSenderId: "...",
  appId: "..."
};
*/

// Firebase > Proje ayarları > Cloud Messaging > Web Push sertifikaları > Anahtar çifti
export const vapidKey = '';

// Cloudflare'deki bildirim servisinin adresi, ör. https://red-deers-push.KULLANICI.workers.dev
export const pushUrl = '';
