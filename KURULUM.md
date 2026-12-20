# Red Deers kurulum rehberi

Bu adımlar bir kez yapılır. Sonunda uygulama ortak veriyle, yönetici onayıyla ve bildirimlerle çalışır.
Hepsi ücretsiz, kart istemez.

Toplam süre: 20-30 dakika.

---

## A. Firebase (veriler ve giriş)

1. [console.firebase.google.com](https://console.firebase.google.com) adresine Google hesabınla gir.
   **Create a project** (Proje oluştur) de, adı `red-deers` yaz. Google Analytics sorusunda **kapalı** seç.

2. **Giriş sistemini aç:** Sol menü > **Build > Authentication** > **Get started** >
   **Email/Password** > ilk anahtarı aç > **Save**.

3. **Uygulama adresine izin ver:** Authentication > **Settings** sekmesi > **Authorized domains** >
   **Add domain** > `erengul22.github.io` yaz > Add.

4. **Veritabanını aç:** Sol menü > **Build > Firestore Database** > **Create database** >
   Konum olarak **eur3 (europe-west)** seç > **Start in production mode** > Create.

5. **Kuralları yapıştır:** Firestore ekranında **Rules** sekmesi > içindekileri sil >
   [firestore.rules](https://github.com/erengul22/red-deers/blob/main/firestore.rules) dosyasının içeriğini yapıştır > **Publish**.
   (Bu kurallar, onaylanmamış kişilerin hiçbir şey görememesini sağlar.)

6. **Web uygulaması ekle:** Sol üstteki dişli > **Project settings** > **General** > aşağıda
   **Your apps** > `</>` (Web) simgesi > takma ad `Red Deers` > **Register app**.
   Çıkan `firebaseConfig = { ... }` bloğunu kopyala ve **Claude'a gönder** (bu bilgi gizli değil).

7. **Bildirim anahtarı:** Project settings > **Cloud Messaging** sekmesi > en altta
   **Web Push certificates** > **Generate key pair**. Çıkan uzun anahtarı kopyala ve **Claude'a gönder** (gizli değil).

8. **Servis hesabı anahtarı (GİZLİ):** Project settings > **Service accounts** sekmesi >
   **Generate new private key** > Generate key. Bilgisayarına bir `.json` dosyası iner.
   **Bu dosyayı kimseyle, Claude dahil, paylaşma.** Sadece B bölümünde Cloudflare'e yapıştıracaksın.

---

## B. Cloudflare (bildirim gönderici)

1. [dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up) adresinden ücretsiz hesap aç.

2. Sol menü > **Workers & Pages** (Compute altında olabilir) > **Create** > **Create Worker** (Hello World) >
   adını `red-deers-push` yap > **Deploy**.

3. **Edit code** de. Soldaki `worker.js` içindekileri sil,
   [push-worker.js](https://github.com/erengul22/red-deers/blob/main/worker/push-worker.js) dosyasının içeriğini yapıştır > **Deploy**.

4. Worker sayfasında **Settings** > **Variables and Secrets** > **Add** ile şu 4 değeri ekle
   (Type olarak **Secret** seç), sonra **Deploy**:

   | Ad | Değer |
   |---|---|
   | `FIREBASE_PROJECT_ID` | JSON dosyasındaki `project_id` (ör. `red-deers-1a2b3`) |
   | `SA_CLIENT_EMAIL` | JSON dosyasındaki `client_email` |
   | `SA_PRIVATE_KEY` | JSON dosyasındaki `private_key` değerinin tamamı (`-----BEGIN` ile başlayıp `-----END PRIVATE KEY-----\n` ile biten, tırnaklar hariç) |
   | `ALLOWED_ORIGIN` | `https://erengul22.github.io` |

5. Worker'ın adresini (ör. `https://red-deers-push.KULLANICIADI.workers.dev`) kopyala ve **Claude'a gönder**.

---

## C. Son adım: kendini yönetici yap

Claude ayarları yükledikten sonra:

1. Uygulamayı aç, **Kayıt ol** ile kendi hesabını aç. "Onay bekleniyor" ekranı çıkacak, bu normal.
2. Firebase konsolunda **Firestore Database** > **Data** > `users` > kendi adının olduğu kayıt >
   `role` alanındaki `pending` yazısını `admin` yap > Update.
3. Uygulamaya dön; kendiliğinden açılır. Sağ üstte **Üyeler** simgesi görünür.
   Bundan sonra herkesi uygulamanın içinden onaylarsın, konsola bir daha girmen gerekmez.
