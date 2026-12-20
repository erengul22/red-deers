# Red Deers

Red Deers Amerikan futbolu takımının uygulaması (PWA). Telefonda tarayıcıdan açılıp ana ekrana eklenir.
Adres: https://erengul22.github.io/red-deers/

- `index.html`, `app.js`: uygulama
- `firebase-config.js`: Firebase bağlantısı (boşsa uygulama deneme modunda çalışır)
- `firestore.rules`: veritabanı erişim kuralları (onaysız üye hiçbir şey göremez)
- `worker/push-worker.js`: bildirim gönderen Cloudflare servisi
- `vendor/firebase.js`: Firebase kütüphanesi (firebase@13.4.0, esbuild ile tek dosya)
- Kurulum adımları: [KURULUM.md](KURULUM.md)
