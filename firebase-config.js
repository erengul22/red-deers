// Firebase bağlantı bilgileri. Bunlar gizli değildir, her web uygulamasında açıkça durur.
// Verileri koruyan şey firestore.rules dosyasındaki kurallardır.
// firebaseConfig null kaldığı sürece uygulama "deneme modunda" çalışır (veriler sadece o telefonda).
export const firebaseConfig = {
  apiKey: "AIzaSyDG-niZwYsSohe9wm2h-e2Ez6NzIieJdlc",
  authDomain: "red-deers.firebaseapp.com",
  projectId: "red-deers",
  storageBucket: "red-deers.firebasestorage.app",
  messagingSenderId: "157296747746",
  appId: "1:157296747746:web:a116e7a86cfd6e2a51eabb"
};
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
export const vapidKey = 'BAV8f1SBBVmualaiWryXXOBlckFdUApVJyrhx15XxEaQ7b4Uaq4J_koXhRB1xDGr7CeA9lUIyxAOqqXyxLWmBSU';

// Cloudflare'deki bildirim servisinin adresi, ör. https://red-deers-push.KULLANICI.workers.dev
export const pushUrl = 'https://red-deers-push.erengl778.workers.dev';
