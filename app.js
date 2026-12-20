// Red Deers uygulaması.
// İki modda çalışır:
//  - Deneme modu: firebase-config.js boşsa. Veriler sadece o telefonda durur, rol profilden seçilir.
//  - Gerçek mod: Firebase bağlıysa. Kayıt + yönetici onayı + ortak veri + bildirim.
import { firebaseConfig, vapidKey, pushUrl } from './firebase-config.js';

const LIVE = !!(firebaseConfig && firebaseConfig.projectId);
let FB = null;            // Firebase fonksiyonları (sadece gerçek modda yüklenir)
let auth = null, db = null;

/* ================= Sabitler ve yardımcılar ================= */
const POSITIONS = {
  'Hücum': ['QB (Quarterback)', 'RB (Running Back)', 'FB (Fullback)', 'WR (Wide Receiver)', 'TE (Tight End)', 'C (Center)', 'OG (Offensive Guard)', 'OT (Offensive Tackle)'],
  'Savunma': ['DE (Defensive End)', 'DT (Defensive Tackle)', 'NT (Nose Tackle)', 'LB (Linebacker)', 'CB (Cornerback)', 'S (Safety)'],
  'Özel takım': ['K (Kicker)', 'P (Punter)', 'LS (Long Snapper)', 'KR/PR (Returner)']
};
const ROLE_TR = { pending: 'Onay bekliyor', player: 'Oyuncu', coach: 'Koç', admin: 'Yönetici', rejected: 'Reddedildi' };
const TR_DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const TR_MON = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const DEFAULT_SLOTS = [{ d: 2, t: '18:30' }, { d: 4, t: '18:30' }, { d: 6, t: '12:00' }];
const DEFAULT_SETTINGS = { trainingSlots: DEFAULT_SLOTS, trainingPlace: 'Ana saha', iban: '', ibanName: '' };
const DEFAULT_PRODUCTS = [
  { name: 'Maç forması (numaralı)', price: 1200, icon: 'jersey', sizes: ['S', 'M', 'L', 'XL', 'XXL', '3XL'] },
  { name: 'Kapüşonlu sweat', price: 950, icon: 'hoodie', sizes: ['S', 'M', 'L', 'XL', 'XXL', '3XL'] },
  { name: 'Antrenman tişörtü', price: 450, icon: 'tee', sizes: ['S', 'M', 'L', 'XL', 'XXL', '3XL'] },
  { name: 'Şapka', price: 350, icon: 'cap', sizes: ['Standart'] }
];
const MERCH_ICON = {
  jersey: '<svg viewBox="0 0 40 40"><path d="M13 5l-9 5 2 9 5-2v18h18V17l5 2 2-9-9-5c-1 3-4 4-7 4s-6-1-7-4z" fill="#c8323f" stroke="#fff" stroke-width="1.2"/><text x="20" y="29" font-family="Barlow Condensed,Impact,sans-serif" font-size="13" font-weight="700" fill="#fff" text-anchor="middle">93</text></svg>',
  hoodie: '<svg viewBox="0 0 40 40"><path d="M14 6c1-2 11-2 12 0l8 5 3 18-5 1-2-12v18H10V18L8 30l-5-1 3-18z" fill="#1a0609" stroke="#c8323f" stroke-width="1.4"/><path d="M15 6c0 5 3 7 5 7s5-2 5-7" fill="none" stroke="#c8323f" stroke-width="1.4"/><rect x="14" y="26" width="12" height="5" rx="1" fill="none" stroke="#c8323f"/></svg>',
  tee: '<svg viewBox="0 0 40 40"><path d="M14 6l-10 5 3 7 5-2v19h16V16l5 2 3-7-10-5c-1 3-3 4-6 4s-5-1-6-4z" fill="#3a0d18" stroke="#fff" stroke-width="1.2"/><path d="M12 22h16" stroke="#c8323f" stroke-width="2"/></svg>',
  cap: '<svg viewBox="0 0 40 40"><path d="M6 25c0-9 6-15 14-15s14 6 14 15z" fill="#c8323f" stroke="#fff" stroke-width="1.2"/><path d="M4 25h32l-2 4H8z" fill="#1a0609" stroke="#fff" stroke-width="1.2"/><circle cx="20" cy="10" r="1.6" fill="#fff"/></svg>'
};

const $ = id => document.getElementById(id);
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const uid = () => Math.random().toString(36).slice(2, 10);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const posShort = p => String(p || '').split(' ')[0];
const fmtDate = s => { const d = new Date(s + 'T00:00'); return d.getDate() + ' ' + TR_MON[d.getMonth()] + ' ' + TR_DAYS[d.getDay()]; };
const ago = ts => { const m = Math.round((Date.now() - ts) / 60000); if (m < 1) return 'şimdi'; if (m < 60) return m + ' dk önce'; const h = Math.round(m / 60); if (h < 24) return h + ' sa önce'; return Math.round(h / 24) + ' gün önce'; };
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };

function lsGet(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }

/* ================= Durum ================= */
// S: ekranda gösterilen her şey. Gerçek modda Firebase'den canlı dolar, deneme modunda telefonda saklanır.
let S = {
  me: null, settings: { ...DEFAULT_SETTINGS }, members: [], events: [], announcements: [], excuses: [],
  gym: [], products: [], orders: []
};
const local = lsGet('reddeers-local', { seenAnn: 0, seenInbox: 0 });   // telefonun kendi okundu bilgisi
const saveLocal = () => lsSet('reddeers-local', local);

const isStaff = () => S.me && ['coach', 'admin'].includes(S.me.role);
const isAdmin = () => S.me && S.me.role === 'admin';
// Oynayan kişi: oyuncu rolü ya da profilinde "Ben de oyuncuyum" diyen koç/yönetici.
const playsM = m => m && (m.role === 'player' || (['coach', 'admin'].includes(m.role) && !!m.plays));
const isPlayer = () => playsM(S.me);
const approvedMembers = () => S.members.filter(m => ['player', 'coach', 'admin'].includes(m.role));
// excuses koleksiyonu iki durumu tutar: status 'geliyor' = katılım onayı, diğerleri = mazeret (gelemiyor).
const EX = () => S.excuses.filter(e => e.status !== 'geliyor');
const myRsvp = d => S.excuses.find(e => e.playerId === S.me.id && e.date === d);
const pendingMembers = () => S.members.filter(m => m.role === 'pending');

/* ================= Deneme modu veri katmanı ================= */
const DEMO_KEY = 'reddeers-proto-v3';
function demoSeed() {
  const t = today();
  const nt = (() => { for (let i = 0; i < 14; i++) { const d = addDays(t, i); if ([2, 4, 6].includes(d.getDay())) return iso(d); } })();
  return {
    me: null,
    settings: { ...DEFAULT_SETTINGS, iban: 'TR00 0000 0000 0000 0000 0000 00', ibanName: 'Örnek hesap' },
    members: [
      { id: 'p1', name: 'Mert Yılmaz', pos: 'QB (Quarterback)', no: '12', role: 'player', at: Date.now() - 9e8 },
      { id: 'p2', name: 'Can Demir', pos: 'LB (Linebacker)', no: '54', role: 'player', at: Date.now() - 9e8 },
      { id: 'p3', name: 'Emre Kaya', pos: 'WR (Wide Receiver)', no: '81', role: 'player', at: Date.now() - 9e8 },
      { id: 'p4', name: 'Burak Şahin', pos: 'OT (Offensive Tackle)', no: '74', role: 'pending', at: Date.now() - 36e5 }
    ],
    events: [
      { id: uid(), date: iso(addDays(t, 9)), title: 'Scrimmage (hazırlık maçı)', note: 'Saat 14:00, tam ekipman' },
      { id: uid(), date: iso(addDays(t, 16)), title: 'Film analizi', note: 'Antrenman öncesi, kulüp odası' }
    ],
    announcements: [
      { id: uid(), at: Date.now() - 1728e5, by: 'Koç', title: 'Yeni sezon kıyafetleri', body: 'Merch sekmesinden sipariş verebilirsiniz. Ödemeyi IBAN\'a yapıp açıklamaya adınızı yazın.' },
      { id: uid(), at: Date.now() - 18e6, by: 'Koç', title: 'Cumartesi antrenmanı', body: 'Bu cumartesi tam ekipman (kask + pad) antrenmanı. 30 dakika erken gelin.' }
    ],
    excuses: [{ id: uid(), playerId: 'p2', name: 'Can Demir', no: '54', pos: 'LB (Linebacker)', date: nt, reason: 'İş toplantısı', at: Date.now() - 72e5 }],
    gym: [],
    products: DEFAULT_PRODUCTS.map((p, i) => ({ id: 'm' + (i + 1), ...p })),
    orders: [{ id: uid(), playerId: 'p3', name: 'Emre Kaya', no: '81', productId: 'm1', size: 'L', qty: 1, status: 'bekliyor', at: Date.now() - 864e5 }]
  };
}
const Demo = {
  async start() {
    S = lsGet(DEMO_KEY, null) || demoSeed();
    if (!S.me) showGate('demo-profile'); else enterApp();
  },
  save() { if (!lsSet(DEMO_KEY, S)) toast('Telefon hafızası doldu, eski fotoğrafları silin.'); },
  async add(col, obj) { S[col].push({ id: uid(), ...obj }); this.save(); },
  async del(col, id) { S[col] = S[col].filter(x => x.id !== id); this.save(); },
  async upd(col, id, patch) { const x = S[col].find(x => x.id === id); Object.assign(x, patch); this.save(); },
  async saveSettings(p) { Object.assign(S.settings, p); this.save(); },
  async saveProfile(p) {
    const id = S.me?.id || uid();
    S.me = { ...(S.me || {}), id, ...p };
    const i = S.members.findIndex(m => m.id === id);
    const m = { id, name: p.name, pos: p.pos, no: p.no, role: S.me.role, plays: !!S.me.plays, at: Date.now() };
    if (i >= 0) S.members[i] = m; else S.members.push(m);
    this.save();
  },
  async setRole(id, role) { const m = S.members.find(m => m.id === id); if (m) m.role = role; if (S.me.id === id) S.me.role = role; this.save(); },
  async removeMember(id) { S.members = S.members.filter(m => m.id !== id); this.save(); },
  async notify(target, title, body) { if (target !== 'self' && isStaff()) showLocalNotification(title, body); },
  async signOut() { S.me = null; this.save(); location.reload(); }
};

/* ================= Gerçek mod (Firebase) veri katmanı ================= */
let unsub = [];
const Live = {
  async start() {
    FB = await import('./vendor/firebase.js');
    const app = FB.initializeApp(firebaseConfig);
    auth = FB.getAuth(app);
    try { db = FB.initializeFirestore(app, { localCache: FB.persistentLocalCache({ tabManager: FB.persistentMultipleTabManager() }) }); }
    catch (e) { db = FB.initializeFirestore(app, {}); }
    let meUnsub = null;
    FB.onAuthStateChanged(auth, user => {
      stopListeners(); if (meUnsub) { meUnsub(); meUnsub = null; }
      if (!user) { S.me = null; showGate('login'); return; }
      meUnsub = FB.onSnapshot(FB.doc(db, 'users', user.uid), snap => {
        if (!snap.exists()) { S.me = { id: user.uid, email: user.email, role: null }; showGate('finish-profile'); return; }
        const prevRole = S.me && S.me.role;
        S.me = { id: user.uid, ...snap.data() };
        if (S.me.role === 'pending') return showGate('pending');
        if (S.me.role === 'rejected') return showGate('rejected');
        if (prevRole !== S.me.role || !unsub.length) { startListeners(); enterApp(); registerPushToken().catch(() => { }); }
        else render();
      }, err => { console.error(err); showGate('login'); });
    });
  },
  async add(col, obj) { await FB.addDoc(FB.collection(db, col), obj); },
  async del(col, id) { await FB.deleteDoc(FB.doc(db, col, id)); },
  async upd(col, id, patch) { await FB.updateDoc(FB.doc(db, col, id), patch); },
  async saveSettings(p) { await FB.setDoc(FB.doc(db, 'settings', 'team'), p, { merge: true }); },
  async saveProfile(p) {
    const ref = FB.doc(db, 'users', S.me.id);
    const { name, pos, no } = p;
    if (S.me.role) await FB.updateDoc(ref, p.plays === undefined ? { name, pos, no } : { name, pos, no, plays: !!p.plays });
    else await FB.setDoc(ref, { name, pos, no, email: auth.currentUser.email || '', role: 'pending', at: Date.now() });
  },
  async setRole(id, role) { await FB.updateDoc(FB.doc(db, 'users', id), { role }); },
  async removeMember(id) { await FB.deleteDoc(FB.doc(db, 'users', id)); },
  async notify(target, title, body) {
    if (!pushUrl || !auth.currentUser) return;
    try {
      const t = await auth.currentUser.getIdToken();
      await fetch(pushUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ target, title, body }) });
    } catch (e) { console.warn('Bildirim gönderilemedi', e); }
  },
  async signOut() { stopListeners(); await FB.signOut(auth); }
};

function stopListeners() { unsub.forEach(u => { try { u(); } catch (e) { } }); unsub = []; }
function startListeners() {
  stopListeners();
  const { collection, query, where, orderBy, limit, onSnapshot, doc } = FB;
  const listen = (q, key, sort) => unsub.push(onSnapshot(q, snap => {
    S[key] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    if (sort) S[key].sort(sort);
    scheduleRender();
  }, err => console.warn(key, err.code)));
  unsub.push(onSnapshot(doc(db, 'settings', 'team'), snap => {
    S.settings = { ...DEFAULT_SETTINGS, ...(snap.exists() ? snap.data() : {}) };
    if (!snap.exists() && isStaff()) Live.saveSettings(DEFAULT_SETTINGS).catch(() => { });
    scheduleRender();
  }));
  const usersQ = isStaff() ? collection(db, 'users') : query(collection(db, 'users'), where('role', 'in', ['player', 'coach', 'admin']));
  listen(usersQ, 'members');
  listen(collection(db, 'events'), 'events');
  listen(collection(db, 'announcements'), 'announcements');
  unsub.push(onSnapshot(collection(db, 'products'), snap => {
    S.products = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    if (snap.empty && isAdmin() && !Live._seeded) { Live._seeded = true; DEFAULT_PRODUCTS.forEach(p => Live.add('products', p)); }
    scheduleRender();
  }));
  listen(query(collection(db, 'excuses'), where('date', '>=', iso(addDays(today(), -60)))), 'excuses');
  if (isStaff()) {
    listen(query(collection(db, 'gym'), orderBy('at', 'desc'), limit(60)), 'gym');
    listen(collection(db, 'orders'), 'orders');
  } else {
    listen(query(collection(db, 'gym'), where('playerId', '==', S.me.id)), 'gym', (a, b) => b.at - a.at);
    listen(query(collection(db, 'orders'), where('playerId', '==', S.me.id)), 'orders');
  }
}
let rq = 0;
function scheduleRender() { cancelAnimationFrame(rq); rq = requestAnimationFrame(() => { if (!$('app').classList.contains('hidden')) render(); }); }

const B = LIVE ? Live : Demo;

/* ================= Küçük arayüz yardımcıları ================= */
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.add('hidden'), 2600); }
function openSheet(html) {
  $('sheetIn').innerHTML = '<button class="xbtn" id="sheetX" aria-label="Kapat">✕</button><div class="grab"></div>' + html;
  if (!document.body.classList.contains('lock')) { lockY = window.scrollY; document.body.style.top = -lockY + 'px'; document.body.classList.add('lock'); }
  $('sheet').classList.remove('hidden'); $('sheetIn').scrollTop = 0;
  $('sheetX').onclick = closeSheet;
}
let lockY = 0;
function closeSheet() {
  $('sheet').classList.add('hidden');
  if (document.body.classList.contains('lock')) { document.body.classList.remove('lock'); document.body.style.top = ''; window.scrollTo(0, lockY); }
}
$('sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet(); });
async function busy(btn, fn) {
  if (btn.disabled) return; btn.disabled = true;
  try { await fn(); } catch (e) { console.error(e); toast(errText(e)); } finally { btn.disabled = false; }
}
function errText(e) {
  const c = e && e.code || '';
  return ({
    'auth/invalid-email': 'E-posta adresi geçersiz.',
    'auth/email-already-in-use': 'Bu e-posta ile zaten kayıt var. Giriş yapmayı dene.',
    'auth/weak-password': 'Şifre en az 6 karakter olmalı.',
    'auth/invalid-credential': 'E-posta ya da şifre yanlış.',
    'auth/wrong-password': 'E-posta ya da şifre yanlış.',
    'auth/user-not-found': 'Bu e-posta ile kayıt yok.',
    'auth/too-many-requests': 'Çok fazla deneme yapıldı, biraz sonra tekrar dene.',
    'auth/network-request-failed': 'İnternet bağlantısı yok.',
    'permission-denied': 'Bu işlem için yetkin yok.'
  })[c] || 'Bir sorun oldu, tekrar dene.';
}
async function showLocalNotification(title, body) {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) reg.showNotification(title, { body, icon: 'icons/icon-192.png' });
  } catch (e) { }
}
function positionSelect(id, val) {
  return `<select id="${id}"><option value="">Mevkini seç</option>${Object.entries(POSITIONS).map(([g, l]) =>
    `<optgroup label="${g}">${l.map(x => `<option ${val === x ? 'selected' : ''}>${x}</option>`).join('')}</optgroup>`).join('')}</select>`;
}
const installHint = () => isIOS && !isStandalone()
  ? `<div class="banner"><b>Ana ekrana ekle</b>Safari'de alttaki Paylaş düğmesine bas, "Ana Ekrana Ekle"yi seç. Bildirimler iPhone'da sadece böyle çalışır.</div>` : '';

/* ================= Giriş kapısı (giriş, kayıt, onay bekleme) ================= */
let gateMode = 'login';
function showGate(mode) {
  gateMode = mode;
  $('app').classList.add('hidden'); closeSheet();
  const g = $('gate'); g.classList.remove('hidden');
  const me = S.me || {};
  const logo = '<img class="logo" src="icons/logo.png" alt="Red Deers">';
  const profileFields = (m) => `
    <label for="gN">Adın soyadın</label><input id="gN" value="${esc(m.name || '')}" autocomplete="name" maxlength="50">
    <label for="gP">Mevki</label>${positionSelect('gP', m.pos)}
    <label for="gNo">Forma numarası</label><input id="gNo" value="${esc(m.no || '')}" inputmode="numeric" maxlength="2" placeholder="Örn. 12">`;
  if (mode === 'login' || mode === 'signup') {
    g.innerHTML = `${logo}<h2>Red Deers</h2>${installHint()}
      <div class="seg"><button id="gLogin" class="${mode === 'login' ? 'on' : ''}">Giriş yap</button><button id="gSignup" class="${mode === 'signup' ? 'on' : ''}">Kayıt ol</button></div>
      <form id="gForm" novalidate>
        ${mode === 'signup' ? profileFields({}) : ''}
        <label for="gE">E-posta</label><input id="gE" type="email" autocomplete="email" inputmode="email">
        <label for="gW">Şifre</label><input id="gW" type="password" autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}" minlength="6">
        <div class="err" id="gErr"></div>
        <button class="btn block" id="gGo" type="submit">${mode === 'signup' ? 'Kayıt ol' : 'Giriş yap'}</button>
      </form>
      ${mode === 'login' ? '<div class="center"><button class="link" id="gForgot">Şifremi unuttum</button></div>' : '<div class="muted small center" style="margin-top:12px">Kaydın yönetici onayından sonra açılır.</div>'}`;
    $('gLogin').onclick = () => showGate('login');
    $('gSignup').onclick = () => showGate('signup');
    $('gForm').onsubmit = e => {
      e.preventDefault();
      const email = $('gE').value.trim(), pw = $('gW').value;
      const err = m => $('gErr').textContent = m;
      if (mode === 'signup') {
        const p = { name: $('gN').value.trim(), pos: $('gP').value, no: $('gNo').value.trim() };
        if (!p.name || !p.pos || !p.no) return err('Ad, mevki ve numara gerekli.');
        if (!/^\d{1,2}$/.test(p.no)) return err('Forma numarası 0-99 arası olmalı.');
        pendingProfile = p;
      }
      if (!email || !pw) return err('E-posta ve şifre gerekli.');
      busy($('gGo'), async () => {
        try {
          if (mode === 'signup') await FB.createUserWithEmailAndPassword(auth, email, pw);
          else await FB.signInWithEmailAndPassword(auth, email, pw);
        } catch (e) { err(errText(e)); }
      });
    };
    const f = $('gForgot'); if (f) f.onclick = async () => {
      const email = $('gE').value.trim();
      if (!email) return $('gErr').textContent = 'Önce e-posta adresini yaz.';
      try { await FB.sendPasswordResetEmail(auth, email); toast('Şifre sıfırlama e-postası gönderildi'); }
      catch (e) { $('gErr').textContent = errText(e); }
    };
  } else if (mode === 'finish-profile') {
    // Hesap açıldı, profil kaydı yapılacak (kayıt formundan gelen bilgilerle otomatik)
    if (pendingProfile) { const p = pendingProfile; pendingProfile = null; finishProfile(p); g.innerHTML = `${logo}<h2>Kaydediliyor…</h2>`; return; }
    g.innerHTML = `${logo}<h2>Takım kartın</h2><div class="muted center">Devam etmek için bilgilerini doldur.</div>
      ${profileFields(me)}<div class="err" id="gErr"></div>
      <button class="btn block" id="gGo">Gönder</button>
      <div class="center"><button class="link" id="gOut">Çıkış yap</button></div>`;
    $('gGo').onclick = () => {
      const p = { name: $('gN').value.trim(), pos: $('gP').value, no: $('gNo').value.trim() };
      if (!p.name || !p.pos || !/^\d{1,2}$/.test(p.no)) return $('gErr').textContent = 'Ad, mevki ve numara (0-99) gerekli.';
      busy($('gGo'), () => finishProfile(p));
    };
    $('gOut').onclick = () => B.signOut();
  } else if (mode === 'pending') {
    g.innerHTML = `${logo}<h2>Onay bekleniyor</h2>
      <div class="card center"><b>${esc(me.name)}</b> · #${esc(me.no)} · ${esc(posShort(me.pos))}
      <div class="muted" style="margin-top:8px">Kaydın alındı. Yönetici onayladığında uygulama kendiliğinden açılacak.</div></div>
      ${installHint()}
      <div class="center"><button class="link" id="gOut">Çıkış yap</button></div>`;
    $('gOut').onclick = () => B.signOut();
  } else if (mode === 'rejected') {
    g.innerHTML = `${logo}<h2>Kaydın onaylanmadı</h2>
      <div class="card center muted">Bir yanlışlık olduğunu düşünüyorsan takım yöneticisiyle konuş.</div>
      <div class="center"><button class="link" id="gOut">Çıkış yap</button></div>`;
    $('gOut').onclick = () => B.signOut();
  } else if (mode === 'demo-profile') {
    g.innerHTML = `${logo}<h2>Hoş geldin</h2><div class="banner"><b>Deneme sürümü</b>Veriler sadece bu telefonda tutulur.</div>
      ${profileFields({})}
      <label for="gR">Rol (deneme için)</label>
      <select id="gR"><option value="player">Oyuncu</option><option value="coach">Koç</option><option value="admin">Yönetici</option></select>
      <div class="err" id="gErr"></div><button class="btn block" id="gGo">Başla</button>`;
    $('gGo').onclick = async () => {
      const p = { name: $('gN').value.trim(), pos: $('gP').value, no: $('gNo').value.trim(), role: $('gR').value };
      if (!p.name || ((!p.pos || !p.no) && p.role === 'player')) return $('gErr').textContent = 'Ad, mevki ve numara gerekli.';
      await Demo.saveProfile(p); enterApp(); toast('Hoş geldin ' + p.name.split(' ')[0]);
    };
  }
}
let pendingProfile = null;
async function finishProfile(p) {
  try {
    await Live.saveProfile(p);
    Live.notify('admins', 'Yeni kayıt: ' + p.name, `#${p.no} ${posShort(p.pos)} onay bekliyor.`);
  } catch (e) { console.error(e); toast(errText(e)); }
}

function enterApp() {
  $('gate').classList.add('hidden');
  $('app').classList.remove('hidden');
  render();
}

/* ================= Sekmeler ================= */
const ICONS = {
  takvim: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="17" rx="3"/><path d="M3 9h18M8 2v4M16 2v4"/></svg>',
  duyuru: '<svg viewBox="0 0 24 24"><path d="M3 11v2a1 1 0 0 0 1 1h3l6 4V6L7 10H4a1 1 0 0 0-1 1z"/><path d="M17 8a5 5 0 0 1 0 8"/></svg>',
  antrenman: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="10" ry="6" transform="rotate(-35 12 12)"/><path d="M9 15l6-6M10 11l1 1M11.5 9.5l1 1M12.5 13l1 1"/></svg>',
  agirlik: '<svg viewBox="0 0 24 24"><path d="M6 7v10M18 7v10M3 9v6M21 9v6M6 12h12"/></svg>',
  merch: '<svg viewBox="0 0 24 24"><path d="M8 3l-5 3 2 5 3-1v11h8V10l3 1 2-5-5-3a4 4 0 0 1-8 0z"/></svg>'
};
const TABS = [['takvim', 'Takvim'], ['duyuru', 'Duyuru'], ['antrenman', 'Antrenman'], ['agirlik', 'Ağırlık'], ['merch', 'Merch']];
let tab = 'takvim';
let calMonth = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })();
let calSel = iso(new Date());
const bind = {};

function render() {
  if (!S.me) return;
  $('nav').innerHTML = TABS.map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${ICONS[k]}<span>${l}</span></button>`).join('');
  document.querySelectorAll('#nav button').forEach(b => b.onclick = () => { tab = b.dataset.tab; render(); window.scrollTo(0, 0); });
  $('title').textContent = TABS.find(t => t[0] === tab)[1];
  if (!$('sheet').classList.contains('hidden') && document.activeElement && $('sheet').contains(document.activeElement)) { /* form açıkken arka planı yenilemeyi atlamıyoruz, sadece görünüm */ }
  $('view').innerHTML = notifBanner() + ({ takvim: vTakvim, duyuru: vDuyuru, antrenman: vAntrenman, agirlik: vAgirlik, merch: vMerch })[tab]();
  bind[tab] && bind[tab]();
  const nb = $('nbOn'); if (nb) nb.onclick = () => enableNotifications();
  const nx = $('nbX'); if (nx) nx.onclick = () => { local.hideNotifBanner = true; saveLocal(); render(); };
  refreshBadges();
}
// Antrenman programı: her gün için ayrı saat. trainingSlots = [{ d: haftanın günü (0=Pazar), t: 'SS:DD' }]
function slots() { const s = S.settings.trainingSlots; return Array.isArray(s) ? s : DEFAULT_SLOTS; }
function trainTime(day) { const x = slots().find(x => x.d === day); return x ? x.t : ''; }
function isTrainWeekday(day) { return slots().some(x => x.d === day); }
function timeOf(s) { return trainTime(new Date(s + 'T00:00').getDay()); }
function isTrainingDay(s) { return isTrainWeekday(new Date(s + 'T00:00').getDay()); }
function upcomingTrainings(n) { const out = []; const d = today(); for (let i = 0; out.length < n && i < 60; i++) { const x = addDays(d, i); if (isTrainWeekday(x.getDay())) out.push(iso(x)); } return out; }

function notifBanner() {
  if (local.hideNotifBanner || !('Notification' in window) || Notification.permission !== 'default') return '';
  if (isIOS && !isStandalone()) return installHint();
  const why = isStaff() ? 'Mazeret, sipariş ve yeni kayıtlarda haberin olsun.' : 'Duyurulardan ve onaylardan haberin olsun.';
  return `<div class="banner"><b>Bildirimleri aç</b>${why}<div class="row" style="margin-top:10px"><button class="btn sm" id="nbOn">Aç</button><button class="btn ghost sm" id="nbX">Sonra</button></div></div>`;
}

/* ----- Takvim ----- */
function vTakvim() {
  const y = calMonth.getFullYear(), m = calMonth.getMonth();
  const first = new Date(y, m, 1), offset = (first.getDay() + 6) % 7, start = addDays(first, -offset), todayS = iso(new Date());
  let cells = '';
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i), s = iso(d);
    const tr = isTrainWeekday(d.getDay());
    const ev = S.events.some(e => e.date === s), ex = EX().some(e => e.date === s);
    cells += `<div class="d ${d.getMonth() !== m ? 'out' : ''} ${s === todayS ? 'today' : ''} ${tr ? 'tr' : ''} ${s === calSel ? 'sel' : ''}" data-d="${s}">${d.getDate()}<span class="dots">${ev ? '<i></i>' : ''}${ex ? '<i class="x"></i>' : ''}</span></div>`;
  }
  const dayEvents = S.events.filter(e => e.date === calSel), dayEx = EX().filter(e => e.date === calSel), tr = isTrainingDay(calSel);
  const past = calSel < todayS;
  return `<div class="card">
    <div class="cal-head"><button class="btn ghost sm" id="prevM" aria-label="Önceki ay">‹</button><b>${TR_MON[m]} ${y}</b><button class="btn ghost sm" id="nextM" aria-label="Sonraki ay">›</button></div>
    <div class="cal">${['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'].map(x => `<div class="dn">${x}</div>`).join('')}${cells}</div>
    <div class="legend"><span><b style="background:var(--wine)"></b>Antrenman</span><span><b style="background:#fff;border-radius:50%;width:8px;height:8px"></b>Etkinlik</span><span><b style="background:var(--warn);border-radius:50%;width:8px;height:8px"></b>Mazeret var</span></div>
  </div>
  <h3>${fmtDate(calSel)}</h3>
  ${tr ? `<div class="card"><div class="row"><div class="grow"><b>Antrenman</b><div class="muted">${esc(timeOf(calSel))} · ${esc(S.settings.trainingPlace)}</div></div>
     ${isPlayer() && !past ? `<button class="btn sm" data-excuse="${calSel}">Gelemeyeceğim</button>` : ''}</div>
     ${dayEx.length ? `<div class="muted small" style="margin-top:8px">Gelemeyecek: ${dayEx.map(e => esc(e.name) + ' (#' + esc(e.no) + ')').join(', ')}</div>` : ''}</div>` : ''}
  ${dayEvents.map(e => `<div class="card"><b>${esc(e.title)}</b><div class="muted">${esc(e.note)}</div>
     ${isStaff() ? `<button class="btn ghost sm" style="margin-top:8px" data-delev="${e.id}">Sil</button>` : ''}</div>`).join('')}
  ${!tr && !dayEvents.length ? '<div class="empty">Bu gün için plan yok.</div>' : ''}
  ${isStaff() ? `<button class="btn block" id="addEv">+ Etkinlik ekle</button>` : ''}`;
}
bind.takvim = () => {
  $('prevM').onclick = () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1); render(); };
  $('nextM').onclick = () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1); render(); };
  document.querySelectorAll('.cal .d').forEach(c => c.onclick = () => { calSel = c.dataset.d; render(); });
  bindExcuseButtons();
  document.querySelectorAll('[data-delev]').forEach(b => b.onclick = () => busy(b, async () => { await B.del('events', b.dataset.delev); if (!LIVE) render(); }));
  const a = $('addEv'); if (a) a.onclick = () => {
    openSheet(`<h2>Etkinlik ekle</h2>
      <label for="evD">Tarih</label><input type="date" id="evD" value="${calSel}">
      <label for="evT">Başlık</label><input id="evT" placeholder="Örn. Maç, scrimmage, film analizi" maxlength="80">
      <label for="evN">Not</label><input id="evN" placeholder="Saat, yer..." maxlength="200">
      <label style="display:flex;gap:10px;align-items:center;color:var(--text)"><input type="checkbox" id="evP" style="width:22px;height:22px;-webkit-appearance:checkbox;appearance:auto" checked> Herkese bildirim gönder</label>
      <button class="btn block" style="margin-top:16px" id="evSave">Kaydet</button>`);
    $('evSave').onclick = () => {
      const title = $('evT').value.trim(); if (!title) return toast('Başlık yazın');
      busy($('evSave'), async () => {
        await B.add('events', { date: $('evD').value, title, note: $('evN').value.trim(), at: Date.now() });
        if ($('evP').checked) B.notify('all', 'Yeni etkinlik: ' + title, fmtDate($('evD').value));
        closeSheet(); if (!LIVE) render(); toast('Etkinlik eklendi');
      });
    };
  };
};

/* ----- Mazeret ----- */
function bindExcuseButtons() { document.querySelectorAll('[data-excuse]').forEach(b => b.onclick = () => openExcuse(b.dataset.excuse)); }
function openExcuse(preset) {
  const days = upcomingTrainings(8);
  if (!days.length) return toast('Yaklaşan antrenman yok');
  openSheet(`<h2>Mazeret bildir</h2>
    <div class="muted">Seçtiğin gün koçlara bildirim gider. Mazeretler takımdaki herkese görünür.</div>
    <label for="exD">Gelemeyeceğin antrenman</label>
    <select id="exD">${days.map(d => `<option value="${d}" ${d === preset ? 'selected' : ''}>${fmtDate(d)} · ${esc(timeOf(d))}</option>`).join('')}</select>
    <label for="exR">Mazeret</label>
    <textarea id="exR" maxlength="300" placeholder="Örn. sakatlık, iş, sınav..."></textarea>
    <button class="btn block" style="margin-top:16px" id="exSave">Gönder</button>`);
  $('exSave').onclick = () => {
    const r = $('exR').value.trim(), date = $('exD').value; if (!r) return toast('Mazeret yazın');
    if (EX().some(e => e.playerId === S.me.id && e.date === date)) return toast('Bu gün için zaten mazeret bildirdin');
    const prev = myRsvp(date);
    busy($('exSave'), async () => {
      if (prev) await B.del('excuses', prev.id);
      await B.add('excuses', { playerId: S.me.id, name: S.me.name, no: S.me.no, pos: S.me.pos, date, reason: r, at: Date.now() });
      B.notify('staff', `Mazeret: ${S.me.name} (#${S.me.no})`, `${fmtDate(date)} antrenmanına gelemeyecek. ${r}`);
      closeSheet(); if (!LIVE) render(); toast('Mazeretin koçlara iletildi');
    });
  };
}

/* ----- Duyuru ----- */
function vDuyuru() {
  const list = [...S.announcements].sort((a, b) => b.at - a.at);
  return `${isStaff() ? `<button class="btn block" id="addAnn" style="margin-bottom:12px">+ Duyuru yap</button>` : ''}
  ${list.map(a => `<div class="card"><div class="row"><b class="grow">${esc(a.title)}</b>${a.at > local.seenAnn && !isStaff() ? '<span class="pill red">Yeni</span>' : ''}</div>
    <div style="margin-top:6px;white-space:pre-wrap">${esc(a.body)}</div>
    <div class="muted small" style="margin-top:8px">${esc(a.by)} · ${ago(a.at)}</div>
    ${isStaff() ? `<button class="btn ghost sm" style="margin-top:8px" data-delann="${a.id}">Sil</button>` : ''}</div>`).join('') || '<div class="empty">Henüz duyuru yok.</div>'}`;
}
bind.duyuru = () => {
  if (!isStaff()) { setTimeout(() => { local.seenAnn = Date.now(); saveLocal(); refreshBadges(); }, 1500); }
  document.querySelectorAll('[data-delann]').forEach(b => b.onclick = () => busy(b, async () => { await B.del('announcements', b.dataset.delann); if (!LIVE) render(); }));
  const a = $('addAnn'); if (a) a.onclick = () => {
    openSheet(`<h2>Duyuru yap</h2>
      <label for="anT">Başlık</label><input id="anT" maxlength="80">
      <label for="anB">Metin</label><textarea id="anB" maxlength="2000"></textarea>
      <div class="muted small" style="margin-top:8px">Takımdaki herkese bildirim gider.</div>
      <button class="btn block" style="margin-top:16px" id="anSave">Yayınla</button>`);
    $('anSave').onclick = () => {
      const title = $('anT').value.trim(), body = $('anB').value.trim(); if (!title) return toast('Başlık yazın');
      busy($('anSave'), async () => {
        await B.add('announcements', { at: Date.now(), by: S.me.name, title, body });
        B.notify('all', 'Duyuru: ' + title, body.slice(0, 140));
        closeSheet(); if (!LIVE) render(); toast('Duyuru yayınlandı');
      });
    };
  };
};

/* ----- Antrenman ----- */
function vAntrenman() {
  const days = upcomingTrainings(4), st = S.settings;
  return `<div class="card"><div class="muted small">Antrenman günleri</div>
    ${slots().length ? [...slots()].sort((a, b) => ((a.d + 6) % 7) - ((b.d + 6) % 7)).map(x => `<div class="row" style="margin-top:4px"><b class="grow">${TR_DAYS[x.d]}</b><b class="num">${esc(x.t)}</b></div>`).join('') : '<b>Belirlenmedi</b>'}<div class="muted">${esc(st.trainingPlace)}</div>
    ${isStaff() ? `<button class="btn ghost sm" style="margin-top:10px" id="editTr">Düzenle</button>` : ''}</div>
  <h3>Yaklaşan antrenmanlar</h3>
  ${days.map(d => {
    const all = S.excuses.filter(e => e.date === d), ex = all.filter(e => e.status !== 'geliyor'), go = all.filter(e => e.status === 'geliyor');
    const answered = new Set(all.map(e => e.playerId));
    const noAns = S.members.filter(m => playsM(m) && !answered.has(m.id)).sort((a, b) => (Number(a.no) || 999) - (Number(b.no) || 999));
    const mine = myRsvp(d), isGo = mine && mine.status === 'geliyor', isEx = mine && !isGo;
    const chip = m => `<span class="chip">#${esc(m.no || '-')} ${esc(m.name)}</span>`;
    return `<div class="card">
     <div class="row"><b class="grow">${fmtDate(d)} · ${esc(timeOf(d))}</b></div>
     <div class="rsvp-sum"><span class="pill ok">${go.length} geliyor</span><span class="pill ${ex.length ? 'warn' : ''}">${ex.length} gelemiyor</span><span class="pill">${noAns.length} cevap yok</span></div>
     ${isPlayer() ? `<div class="rsvp"><button class="btn sm ${isGo ? 'ok' : 'ghost'}" data-go="${d}">${isGo ? '✓ ' : ''}Geliyorum</button><button class="btn sm ${isEx ? 'no' : 'ghost'}" data-nogo="${d}">${isEx ? '✓ ' : ''}Gelemiyorum</button></div>` : ''}
     ${ex.length ? `<div class="muted small" style="margin-top:12px">Gelemeyecekler</div>` : ''}
     ${ex.map(e => `<div class="row" style="margin-top:8px"><span class="pill">#${esc(e.no)}</span><div class="grow"><b>${esc(e.name)}</b> <span class="muted small">${esc(posShort(e.pos))}</span><div class="muted small">${esc(e.reason)}</div></div>
       ${e.playerId === S.me.id ? `<button class="btn ghost sm" data-delex="${e.id}">Geri al</button>` : ''}</div>`).join('')}
     ${go.length ? `<div class="muted small" style="margin-top:12px">Gelecekler</div><div class="chips">${go.map(chip).join('')}</div>` : ''}
     ${isStaff() && noAns.length ? `<div class="muted small" style="margin-top:12px">Cevap vermeyenler</div><div class="chips">${noAns.map(chip).join('')}</div>` : ''}
     </div>`;
  }).join('') || '<div class="empty">Antrenman günü belirlenmedi.</div>'}`;
}
bind.antrenman = () => {
  document.querySelectorAll('[data-go]').forEach(x => x.onclick = () => busy(x, async () => {
    const d = x.dataset.go, mine = myRsvp(d);
    if (mine && mine.status === 'geliyor') { await B.del('excuses', mine.id); if (!LIVE) render(); return; }
    if (mine) { await B.del('excuses', mine.id); B.notify('staff', `Mazeret geri alındı: ${S.me.name}`, `${fmtDate(d)} antrenmanına gelecek.`); }
    await B.add('excuses', { playerId: S.me.id, name: S.me.name, no: S.me.no, pos: S.me.pos, date: d, reason: '', status: 'geliyor', at: Date.now() });
    if (!LIVE) render(); toast('Görüşürüz sahada!');
  }));
  document.querySelectorAll('[data-nogo]').forEach(x => x.onclick = () => {
    const d = x.dataset.nogo, mine = myRsvp(d);
    if (mine && mine.status !== 'geliyor') return toast('Mazeretin zaten iletildi. Geri almak için "Geri al"a bas.');
    openExcuse(d);
  });
  document.querySelectorAll('[data-delex]').forEach(x => x.onclick = () => busy(x, async () => {
    const e = S.excuses.find(e => e.id === x.dataset.delex);
    await B.del('excuses', x.dataset.delex);
    if (e) B.notify('staff', `Mazeret geri alındı: ${e.name}`, `${fmtDate(e.date)} antrenmanına gelecek.`);
    if (!LIVE) render(); toast('Mazeret geri alındı');
  }));
  const ed = $('editTr'); if (ed) ed.onclick = () => {
    const st = S.settings;
    openSheet(`<h2>Antrenman ayarları</h2><label>Günler ve saatler</label>
      <div class="muted small">Antrenman olan günleri işaretle, yanına saatini yaz.</div>
      <div>${[1, 2, 3, 4, 5, 6, 0].map(d => `<div class="row" style="margin:8px 0"><label style="display:flex;align-items:center;gap:10px;color:var(--text);margin:0;flex:1"><input type="checkbox" data-day="${d}" style="width:22px;height:22px;-webkit-appearance:checkbox;appearance:auto" ${isTrainWeekday(d) ? 'checked' : ''}>${TR_DAYS[d]}</label><input type="time" data-time="${d}" style="width:130px;margin:0" value="${esc(trainTime(d) || '18:30')}"></div>`).join('')}</div>
      <label for="trP">Yer</label><input id="trP" value="${esc(st.trainingPlace)}" maxlength="80">
      <button class="btn block" style="margin-top:16px" id="trSave">Kaydet</button>`);
    $('trSave').onclick = () => busy($('trSave'), async () => {
      const trainingSlots = [...document.querySelectorAll('#sheetIn input[data-day]:checked')].map(c => ({ d: +c.dataset.day, t: document.querySelector(`#sheetIn input[data-time="${c.dataset.day}"]`).value || '18:30' }));
      await B.saveSettings({ trainingSlots, trainingPlace: $('trP').value.trim() });
      closeSheet(); if (!LIVE) render(); toast('Kaydedildi');
    });
  };
};

/* ----- Ağırlık (salon fotoğrafı) ----- */
function vAgirlik() {
  const weekStart = addDays(today(), -6).getTime();
  const mine = S.gym.filter(g => g.playerId === S.me.id);
  const list = isStaff() ? S.gym : mine;
  const pCard = `<div class="card"><div class="row"><div class="grow"><div class="muted small">Son 7 gün</div><b class="num">${mine.filter(g => g.at >= weekStart).length} salon günü</b></div>
        <label class="btn" style="margin:0;color:#fff">Fotoğraf ekle<input type="file" accept="image/*" id="gymIn" class="hidden"></label></div>
        <div class="muted small" style="margin-top:8px">Salondayken fotoğraf çek, koç görsün.</div></div>`;
  const sCard = `<div class="card"><div class="muted small">Takımın son 7 günü</div><b class="num">${S.gym.filter(g => g.at >= weekStart).length} salon fotoğrafı</b>
        <div class="muted small" style="margin-top:6px">${leaderboard(weekStart)}</div></div>`;
  const head = (isPlayer() || !isStaff() ? pCard : '') + (isStaff() ? sCard : '');
  return `${head}<h3>${isStaff() ? 'Son fotoğraflar' : 'Fotoğraflarım'}</h3>
  ${list.length ? `<div class="photos">${[...list].sort((a, b) => b.at - a.at).map(g => `<figure data-ph="${g.id}"><img src="${g.img}" alt="" loading="lazy"><figcaption>${isStaff() ? esc(g.name) + '<br>' : ''}${new Date(g.at).toLocaleDateString('tr-TR')}</figcaption></figure>`).join('')}</div>`
    : '<div class="empty">Henüz fotoğraf yok.</div>'}`;
}
function leaderboard(since) {
  const c = {}; S.gym.filter(g => g.at >= since).forEach(g => c[g.name] = (c[g.name] || 0) + 1);
  const top = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return top.length ? top.map(([n, k]) => `${esc(n)}: ${k}`).join(' · ') : 'Bu hafta henüz fotoğraf yok.';
}
bind.agirlik = () => {
  document.querySelectorAll('[data-ph]').forEach(f => f.onclick = () => {
    const g = S.gym.find(x => x.id === f.dataset.ph); if (!g) return;
    const can = g.playerId === S.me.id || isStaff();
    openSheet(`<img src="${g.img}" alt="" style="width:100%;border-radius:12px"><div class="muted small" style="margin-top:8px">${esc(g.name)} · ${new Date(g.at).toLocaleString('tr-TR')}</div>
      ${can ? '<button class="btn ghost block" style="margin-top:12px" id="phDel">Fotoğrafı sil</button>' : ''}`);
    const d = $('phDel'); if (d) d.onclick = () => busy(d, async () => { await B.del('gym', g.id); closeSheet(); if (!LIVE) render(); });
  });
  const i = $('gymIn'); if (!i) return;
  i.onchange = async () => {
    const f = i.files[0]; if (!f) return;
    toast('Fotoğraf yükleniyor…');
    try {
      const img = await shrink(f, 720, 0.7);
      await B.add('gym', { playerId: S.me.id, name: S.me.name, img, at: Date.now() });
      B.notify('staff', `Salon: ${S.me.name}`, 'Yeni salon fotoğrafı yükledi.');
      if (!LIVE) render(); toast('Fotoğraf eklendi');
    } catch (e) { console.error(e); toast('Fotoğraf yüklenemedi'); }
    i.value = '';
  };
};
function shrink(file, max, q) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file); const im = new Image();
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('resim')); };
    im.onload = () => {
      const s = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      res(c.toDataURL('image/jpeg', q));
    };
    im.src = url;
  });
}

/* ----- Merch ----- */
let merchSeg = 'urunler';
function vMerch() {
  const P = id => S.products.find(p => p.id === id) || { name: 'Silinmiş ürün', price: 0 };
  const oName = o => (o.pname || P(o.productId).name) + (o.opt ? ' · ' + o.opt : '');
  const oPrice = o => (o.price != null ? Number(o.price) : Number(P(o.productId).price)) || 0;
  const orders = isStaff() ? S.orders : S.orders.filter(o => o.playerId === S.me.id);
  const st = o => o.status === 'odendi' ? '<span class="pill ok">Ödendi</span>' : '<span class="pill warn">Ödeme bekleniyor</span>';
  const iban = S.settings.iban ? `<div class="iban">${esc(S.settings.iban)}<br><span class="muted">${esc(S.settings.ibanName)}</span></div>` : '<div class="muted small">IBAN henüz girilmedi.</div>';
  const head = `<div class="seg"><button data-seg="urunler" class="${merchSeg === 'urunler' ? 'on' : ''}">Ürünler</button><button data-seg="siparis" class="${merchSeg === 'siparis' ? 'on' : ''}">${isStaff() ? 'Tüm siparişler' : 'Siparişlerim'} (${orders.length})</button></div>`;
  if (merchSeg === 'urunler') return head + S.products.map(p => `<div class="card prod"><div class="ph" ${p.img ? `data-zoom="${p.id}"` : ''}>${p.img ? `<img src="${p.img}" alt="">` : (MERCH_ICON[p.icon] || MERCH_ICON.tee)}</div>
     <div class="grow"><b>${esc(p.name)}</b>${prodOpts(p).length > 1 ? prodOpts(p).map(o => `<div class="muted small">${esc(o.n)}: ${o.p} ₺</div>`).join('') : `<div class="muted">${prodOpts(p)[0].p} ₺</div>`}</div>
     <div class="col">${isPlayer() || !isStaff() ? `<button class="btn sm" data-buy="${p.id}">Sipariş</button>` : ''}${isStaff() ? `<button class="btn ghost sm" data-editp="${p.id}">Düzenle</button><button class="btn ghost sm" data-delp="${p.id}">Sil</button>` : ''}</div></div>`).join('')
    + (isStaff() ? `<button class="btn block" id="addP">+ Ürün ekle</button><div class="card" style="margin-top:12px"><div class="muted small">Ödeme bilgisi</div>${iban}<button class="btn ghost sm" style="margin-top:8px" id="editIban">IBAN'ı düzenle</button></div>` : '');
  const total = orders.filter(o => o.status !== 'odendi').reduce((s, o) => s + oPrice(o) * o.qty, 0);
  return head + (isStaff() && orders.length ? `<div class="card"><div class="row"><div class="grow"><div class="muted small">Bekleyen ödeme</div><b class="num">${total} ₺</b></div><button class="btn sm" id="xlsx">Excel'e aktar</button></div></div>` : '')
    + (orders.length ? [...orders].sort((a, b) => b.at - a.at).map(o => `<div class="card">
     <div class="row"><b class="grow">${esc(oName(o))} · ${esc(o.size)} · ${o.qty} adet</b>${st(o)}</div>
     <div class="muted small" style="margin-top:4px">${isStaff() ? esc(o.name) + ' (#' + esc(o.no) + ') · ' : ''}${oPrice(o) * o.qty} ₺ · ${ago(o.at)}</div>
     ${isStaff() ? `<button class="btn ${o.status === 'odendi' ? 'ghost' : 'ok'} sm" style="margin-top:10px" data-pay="${o.id}">${o.status === 'odendi' ? 'Ödenmedi yap' : 'Ödendi olarak işaretle'}</button>` : ''}
     ${o.playerId === S.me.id && o.status !== 'odendi' ? `<div class="muted small" style="margin-top:8px">Ödemeyi aşağıdaki IBAN'a yap, açıklamaya adını yaz.</div><div style="margin-top:6px">${iban}</div>` : ''}
     </div>`).join('') : '<div class="empty">Sipariş yok.</div>');
}
bind.merch = () => {
  document.querySelectorAll('[data-seg]').forEach(b => b.onclick = () => { merchSeg = b.dataset.seg; render(); });
  document.querySelectorAll('[data-pay]').forEach(b => b.onclick = () => busy(b, async () => {
    const o = S.orders.find(o => o.id === b.dataset.pay); const status = o.status === 'odendi' ? 'bekliyor' : 'odendi';
    await B.upd('orders', o.id, { status });
    if (status === 'odendi') B.notify('user:' + o.playerId, 'Ödemen onaylandı', 'Merch siparişin ödendi olarak işaretlendi.');
    if (!LIVE) render();
  }));
  document.querySelectorAll('[data-delp]').forEach(b => b.onclick = () => busy(b, async () => { await B.del('products', b.dataset.delp); if (!LIVE) render(); }));
  const ap = $('addP'); if (ap) ap.onclick = () => productSheet(null);
  document.querySelectorAll('[data-editp]').forEach(b => b.onclick = () => productSheet(S.products.find(p => p.id === b.dataset.editp)));
  document.querySelectorAll('[data-zoom]').forEach(b => b.onclick = () => { const p = S.products.find(p => p.id === b.dataset.zoom); if (p) openSheet(`<img src="${p.img}" alt="" style="width:100%;border-radius:12px"><h2 style="margin-top:10px">${esc(p.name)}</h2>`); });
  const xb = $('xlsx'); if (xb) xb.onclick = () => exportOrders();
  const ei = $('editIban'); if (ei) ei.onclick = () => {
    openSheet(`<h2>Ödeme bilgisi</h2>
      <label for="iI">IBAN</label><input id="iI" value="${esc(S.settings.iban)}" autocomplete="off" placeholder="TR..">
      <label for="iN">Hesap sahibi</label><input id="iN" value="${esc(S.settings.ibanName)}">
      <button class="btn block" style="margin-top:16px" id="iSave">Kaydet</button>`);
    $('iSave').onclick = () => busy($('iSave'), async () => { await B.saveSettings({ iban: $('iI').value.trim(), ibanName: $('iN').value.trim() }); closeSheet(); if (!LIVE) render(); });
  };
  document.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => {
    const p = S.products.find(p => p.id === b.dataset.buy);
    const opts = prodOpts(p);
    openSheet(`${p.img ? `<img src="${p.img}" alt="" style="width:100%;max-height:260px;object-fit:contain;border-radius:12px;background:#000">` : ''}<h2>${esc(p.name)}</h2>
      ${opts.length > 1 ? `<label for="oO">Seçenek</label><select id="oO">${opts.map((o, i) => `<option value="${i}">${esc(o.n)} · ${o.p} ₺</option>`).join('')}</select>` : `<div class="muted">${opts[0].p} ₺</div>`}
      <label for="oS">Beden</label><select id="oS">${(p.sizes || ['Standart']).map(s => `<option>${esc(s)}</option>`).join('')}</select>
      <label for="oQ">Adet</label><input type="number" id="oQ" min="1" max="10" value="1" inputmode="numeric">
      <div class="card" style="margin-top:14px"><div class="muted small">Ödeme</div><div style="margin-top:6px">${S.settings.iban ? `<div class="iban">${esc(S.settings.iban)}<br><span class="muted">${esc(S.settings.ibanName)}</span></div><button class="btn ghost sm" style="margin-top:8px" id="cpIban">IBAN'ı kopyala</button>` : '<div class="muted small">IBAN henüz girilmedi.</div>'}</div>
        <div class="muted small" style="margin-top:8px">Ödemeyi yaptıktan sonra sorumlu kişi siparişini "Ödendi" olarak işaretleyecek.</div></div>
      <button class="btn block" style="margin-top:12px" id="oSave">Siparişi ver</button>`);
    const cp = $('cpIban'); if (cp) cp.onclick = () => { navigator.clipboard?.writeText(S.settings.iban.replace(/\s/g, '')).then(() => toast('IBAN kopyalandı'), () => toast('Kopyalanamadı')); };
    $('oSave').onclick = () => busy($('oSave'), async () => {
      const q = Math.max(1, Math.min(10, parseInt($('oQ').value) || 1));
      const o = opts[$('oO') ? +$('oO').value : 0];
      await B.add('orders', { playerId: S.me.id, name: S.me.name, no: S.me.no, productId: p.id, pname: p.name, opt: opts.length > 1 ? o.n : '', price: o.p, size: $('oS').value, qty: q, status: 'bekliyor', at: Date.now() });
      B.notify('staff', `Sipariş: ${S.me.name}`, `${p.name}${opts.length > 1 ? ' (' + o.n + ')' : ''} ${$('oS').value} x${q}`);
      closeSheet(); merchSeg = 'siparis'; if (!LIVE) render(); else render(); toast('Sipariş alındı');
    });
  });
};

// Ürün seçenekleri: [{ n: ad, p: fiyat }]. Seçenek yoksa ürünün kendi fiyatı tek seçenektir.
function prodOpts(p) { return Array.isArray(p.options) && p.options.length ? p.options : [{ n: '', p: Number(p.price) || 0 }]; }
function productSheet(p) {
  const opts = p && Array.isArray(p.options) ? p.options.map(o => `${o.n} = ${o.p}`).join('\n') : '';
  let img = p ? p.img || '' : '';
  openSheet(`<h2>${p ? 'Ürünü düzenle' : 'Ürün ekle'}</h2>
    <label for="pN">Ürün adı</label><input id="pN" maxlength="60" value="${esc(p ? p.name : '')}">
    <label>Görsel</label>
    <div class="row"><div class="ph-prev" id="pPrev">${img ? `<img src="${img}" alt="">` : '<span class="muted small">Yok</span>'}</div>
      <label class="btn ghost sm" style="margin:0">Fotoğraf seç<input type="file" accept="image/*" id="pImg" hidden></label>
      <button class="btn ghost sm" id="pImgX" ${img ? '' : 'hidden'}>Kaldır</button></div>
    <label for="pPr">Fiyat (₺)</label><input id="pPr" inputmode="numeric" type="number" min="0" value="${p ? Number(p.price) || '' : ''}">
    <label for="pO">Seçenekler (isteğe bağlı)</label>
    <textarea id="pO" rows="4" placeholder="Takım (sweat + eşofman) = 2400&#10;Sadece sweat = 1300&#10;Sadece eşofman = 1200">${esc(opts)}</textarea>
    <div class="muted small">Her satıra bir seçenek: ad = fiyat. Doluysa oyuncu sipariş verirken bunlardan birini seçer ve üstteki fiyat kullanılmaz.</div>
    <label for="pS">Bedenler (virgülle)</label><input id="pS" value="${esc(p ? (p.sizes || []).join(', ') : 'S, M, L, XL, XXL')}">
    <button class="btn block" style="margin-top:16px" id="pSave">${p ? 'Kaydet' : 'Ekle'}</button>`);
  const prev = () => { $('pPrev').innerHTML = img ? `<img src="${img}" alt="">` : '<span class="muted small">Yok</span>'; $('pImgX').hidden = !img; };
  $('pImg').onchange = async () => {
    const f = $('pImg').files[0]; if (!f) return;
    try { img = await shrink(f, 640, 0.72); prev(); } catch (e) { toast('Fotoğraf okunamadı'); }
  };
  $('pImgX').onclick = () => { img = ''; prev(); };
  $('pSave').onclick = () => {
    const name = $('pN').value.trim(); if (!name) return toast('Ürün adı yazın');
    const lines = $('pO').value.split('\n').map(l => l.trim()).filter(Boolean);
    const options = [];
    for (const l of lines) {
      const m = l.match(/^(.*?)[=:]\s*([\d.,]+)\s*(₺|tl)?$/i);
      if (!m || !m[1].trim()) return toast('Seçenek satırı anlaşılmadı: ' + l);
      options.push({ n: m[1].trim(), p: Number(m[2].replace(/\./g, '').replace(',', '.')) || 0 });
    }
    const data = { name, price: options.length ? Math.min(...options.map(o => o.p)) : Number($('pPr').value) || 0, options, img,
      sizes: $('pS').value.split(',').map(s => s.trim()).filter(Boolean), icon: p ? p.icon || 'tee' : 'tee' };
    busy($('pSave'), async () => {
      if (p) await B.upd('products', p.id, data); else await B.add('products', data);
      closeSheet(); if (!LIVE) render(); toast('Kaydedildi');
    });
  };
}

/* ----- Siparişleri Excel'e aktar (.xlsx, ek kütüphane olmadan) ----- */
function exportOrders() {
  const P = id => S.products.find(p => p.id === id) || {};
  const rows = [['Tarih', 'Ad soyad', 'Forma no', 'Ürün', 'Seçenek', 'Beden', 'Adet', 'Birim fiyat (₺)', 'Toplam (₺)', 'Durum']];
  [...S.orders].sort((a, b) => a.at - b.at).forEach(o => {
    const price = (o.price != null ? Number(o.price) : Number(P(o.productId).price)) || 0;
    rows.push([new Date(o.at).toLocaleString('tr-TR'), o.name || '', o.no || '', o.pname || P(o.productId).name || 'Silinmiş ürün', o.opt || '', o.size || '', Number(o.qty) || 0, price, price * (Number(o.qty) || 0), o.status === 'odendi' ? 'Ödendi' : 'Ödeme bekleniyor']);
  });
  const blob = makeXlsx(rows), fname = `red-deers-siparisler-${iso(new Date())}.xlsx`;
  const file = new File([blob], fname, { type: blob.type });
  if ((isIOS || /android/i.test(navigator.userAgent)) && navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: 'Siparişler' }).catch(() => { });
  } else {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fname;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
}
function makeXlsx(rows) {
  const x = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const col = i => String.fromCharCode(65 + i);
  const sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'
    + [18, 22, 10, 28, 24, 10, 8, 16, 14, 18].map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols><sheetData>'
    + rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((v, ci) => {
      const ref = col(ci) + (ri + 1), st = ri === 0 ? ' s="1"' : '';
      return typeof v === 'number' ? `<c r="${ref}"${st}><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${x(v)}</t></is></c>`;
    }).join('') + '</row>').join('') + `</sheetData><autoFilter ref="A1:${col(rows[0].length - 1)}${rows.length}"/></worksheet>`;
  const files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Siparişler" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">\'Siparişler\'!$A$1:$' + col(rows[0].length - 1) + '$' + rows.length + '</definedName></definedNames></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'xl/styles.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
    'xl/worksheets/sheet1.xml': sheet
  };
  return new Blob([zipStore(files)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
// Sıkıştırmasız ZIP (xlsx bir ZIP dosyasıdır).
function zipStore(files) {
  const enc = new TextEncoder(), crcT = zipStore.t || (zipStore.t = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }));
  const crc = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const parts = [], central = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const nb = enc.encode(name), db = enc.encode(text), c = crc(db);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint32(14, c, true); h.setUint32(18, db.length, true); h.setUint32(22, db.length, true); h.setUint16(26, nb.length, true);
    parts.push(new Uint8Array(h.buffer), nb, db);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint32(16, c, true); ch.setUint32(20, db.length, true); ch.setUint32(24, db.length, true); ch.setUint16(28, nb.length, true); ch.setUint32(42, off, true);
    central.push(new Uint8Array(ch.buffer), nb);
    off += 30 + nb.length + db.length;
  }
  const cs = central.reduce((s, b) => s + b.length, 0), n = Object.keys(files).length;
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, n, true); e.setUint16(10, n, true); e.setUint32(12, cs, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)]);
}

/* ================= Bildirim kutusu ve rozetler ================= */
// Koç/yönetici için: son mazeretler, siparişler, salon fotoğrafları ve yeni kayıtlar.
function inboxItems() {
  const items = [];
  EX().forEach(e => items.push({ at: e.at, title: `Mazeret: ${e.name} (#${e.no})`, body: `${fmtDate(e.date)} · ${e.reason}` }));
  S.orders.forEach(o => { const p = S.products.find(p => p.id === o.productId); items.push({ at: o.at, title: `Sipariş: ${o.name}`, body: `${p ? p.name : ''} ${o.size} x${o.qty}` }); });
  S.gym.forEach(g => items.push({ at: g.at, title: `Salon: ${g.name}`, body: 'Yeni salon fotoğrafı' }));
  if (isAdmin()) pendingMembers().forEach(m => items.push({ at: m.at || 0, title: `Yeni kayıt: ${m.name}`, body: 'Onay bekliyor' }));
  return items.filter(i => i.at).sort((a, b) => b.at - a.at).slice(0, 40);
}
function refreshBadges() {
  const b = $('bellBadge');
  const n = isStaff() ? inboxItems().filter(x => x.at > local.seenInbox).length : S.announcements.filter(a => a.at > local.seenAnn).length;
  b.textContent = n > 99 ? '99+' : n; b.classList.toggle('hidden', n === 0);
  $('usersBtn').classList.toggle('hidden', !isAdmin());
  const p = pendingMembers().length, ub = $('usersBadge');
  ub.textContent = p; ub.classList.toggle('hidden', !isAdmin() || p === 0);
}
$('bellBtn').onclick = () => {
  if (!isStaff()) { tab = 'duyuru'; render(); return; }
  const list = inboxItems();
  openSheet(`<h2>Bildirimler</h2>${list.length ? list.map(n => `<div class="card"><div class="row"><b class="grow">${esc(n.title)}</b>${n.at > local.seenInbox ? '<span class="pill red">Yeni</span>' : ''}</div><div class="muted small">${esc(n.body)}</div><div class="muted small" style="margin-top:4px">${ago(n.at)}</div></div>`).join('') : '<div class="empty">Bildirim yok.</div>'}`);
  local.seenInbox = Date.now(); saveLocal(); refreshBadges();
};

/* ================= Üyeler (yönetici) ================= */
$('usersBtn').onclick = () => openMembers();
function openMembers() {
  const pend = pendingMembers(), mem = approvedMembers().sort((a, b) => (Number(a.no) || 999) - (Number(b.no) || 999));
  const rej = S.members.filter(m => m.role === 'rejected');
  const del = m => `<button class="btn no sm" data-delm="${m.id}" aria-label="Sil">Sil</button>`;
  const row = m => `<div class="mrow"><span class="pill">#${esc(m.no || '-')}</span><div class="grow"><b>${esc(m.name)}</b><div class="muted small">${esc(m.pos || '')}${m.email ? ' · ' + esc(m.email) : ''}</div></div>`;
  openSheet(`<h2>Üyeler</h2>
    <h3>Onay bekleyenler (${pend.length})</h3>
    <div class="card">${pend.length ? pend.map(m => `${row(m)}<div class="acts"><button class="btn ok sm" data-appr="${m.id}">Onayla</button><button class="btn ghost sm" data-rej="${m.id}">Reddet</button>${del(m)}</div></div>`).join('') : '<div class="muted">Bekleyen kayıt yok.</div>'}</div>
    <h3>Takım (${mem.length})</h3>
    <div class="card">${mem.map(m => `${row(m)}${m.id === S.me.id ? `<span class="pill">${ROLE_TR[m.role]}</span>` : `<div class="acts"><select data-role="${m.id}" aria-label="Rol">${['player', 'coach', 'admin'].map(r => `<option value="${r}" ${m.role === r ? 'selected' : ''}>${ROLE_TR[r]}</option>`).join('')}<option value="rejected">Takımdan çıkar</option></select>${del(m)}</div>`}</div>`).join('')}</div>
    ${rej.length ? `<h3>Reddedilenler (${rej.length})</h3><div class="card">${rej.map(m => `${row(m)}<div class="acts"><button class="btn ghost sm" data-appr="${m.id}">Onayla</button>${del(m)}</div></div>`).join('')}</div>` : ''}
    <div class="muted small">Koç: duyuru, etkinlik ve sipariş yönetir. Yönetici: ayrıca üyeleri onaylar. Sil: kişiyi listeden tamamen kaldırır; tekrar girerse yeniden onay bekler.</div>`);
  const after = () => { if (!LIVE) render(); setTimeout(openMembers, LIVE ? 400 : 0); };
  document.querySelectorAll('[data-appr]').forEach(b => b.onclick = () => busy(b, async () => {
    await B.setRole(b.dataset.appr, 'player');
    B.notify('user:' + b.dataset.appr, 'Kaydın onaylandı', 'Red Deers uygulamasına hoş geldin!');
    toast('Onaylandı'); after();
  }));
  document.querySelectorAll('[data-delm]').forEach(b => b.onclick = () => {
    if (!b.dataset.ok) { b.dataset.ok = 1; b.textContent = 'Emin misin?'; return; }
    busy(b, async () => { await B.removeMember(b.dataset.delm); toast('Silindi'); after(); });
  });
  document.querySelectorAll('[data-rej]').forEach(b => b.onclick = () => busy(b, async () => { await B.setRole(b.dataset.rej, 'rejected'); toast('Reddedildi'); after(); }));
  document.querySelectorAll('[data-role]').forEach(s => s.onchange = async () => {
    try { await B.setRole(s.dataset.role, s.value); toast(s.value === 'rejected' ? 'Takımdan çıkarıldı' : 'Rol güncellendi'); after(); }
    catch (e) { toast(errText(e)); }
  });
}

/* ================= Profil ================= */
$('profBtn').onclick = () => openProfile();
function openProfile() {
  const me = S.me;
  const notifOn = 'Notification' in window && Notification.permission === 'granted';
  const notifState = !('Notification' in window) ? 'Bu tarayıcı bildirimi desteklemiyor.'
    : (isIOS && !isStandalone()) ? 'iPhone\'da bildirim için önce Paylaş > Ana Ekrana Ekle yapıp uygulamayı oradan aç.'
    : 'Durum: ' + ({ granted: 'açık ✓', denied: 'kapalı (telefon ayarlarından açılmalı)', default: 'henüz açılmadı' })[Notification.permission];
  openSheet(`<h2>Profilim</h2>
    <div class="muted small">${ROLE_TR[me.role] || ''}${me.email ? ' · ' + esc(me.email) : ''}</div>
    <label for="pfN">Adın soyadın</label><input id="pfN" value="${esc(me.name || '')}" maxlength="50">
    <label for="pfP">Mevki</label>${positionSelect('pfP', me.pos)}
    <label for="pfNo">Forma numarası</label><input id="pfNo" value="${esc(me.no || '')}" inputmode="numeric" maxlength="2">
    ${isStaff() ? `<label style="display:flex;align-items:center;gap:10px;color:var(--text);margin-top:14px"><input type="checkbox" id="pfPl" style="width:22px;height:22px;-webkit-appearance:checkbox;appearance:auto" ${me.plays ? 'checked' : ''}>Ben de oyuncuyum</label><div class="muted small">İşaretlersen yönetici yetkilerin kalır; Geliyorum/Gelemiyorum, sipariş ve salon fotoğrafı düğmeleri sana da görünür.</div>` : ''}
    ${!LIVE ? `<label for="pfR">Rol (deneme için)</label><select id="pfR">${['player', 'coach', 'admin'].map(r => `<option value="${r}" ${me.role === r ? 'selected' : ''}>${ROLE_TR[r]}</option>`).join('')}</select>` : ''}
    <button class="btn block" style="margin-top:16px" id="pfSave">Kaydet</button>
    ${notifOn ? '' : '<button class="btn ghost block" style="margin-top:8px" id="notifBtn">Bildirimlere izin ver</button>'}
    <div class="muted small" style="margin-top:6px">${notifState}</div>
    ${LIVE ? '<button class="btn ghost block" style="margin-top:8px" id="outBtn">Çıkış yap</button>' : '<button class="btn ghost block" style="margin-top:8px" id="resetBtn">Deneme verilerini sıfırla</button>'}
    ${!LIVE ? '<div class="demo">Deneme sürümü: veriler sadece bu telefonda.</div>' : ''}`);
  $('pfSave').onclick = () => {
    const p = { name: $('pfN').value.trim(), pos: $('pfP').value, no: $('pfNo').value.trim() };
    if (!LIVE) p.role = $('pfR').value;
    if ($('pfPl')) p.plays = $('pfPl').checked;
    if (!p.name) return toast('Ad gerekli');
    busy($('pfSave'), async () => { await B.saveProfile(p); closeSheet(); render(); toast('Kaydedildi'); });
  };
  const nbt = $('notifBtn'); if (nbt) nbt.onclick = () => enableNotifications();
  const o = $('outBtn'); if (o) o.onclick = () => { closeSheet(); B.signOut(); };
  const r = $('resetBtn'); if (r) r.onclick = () => {
    if (r.dataset.ok) { try { localStorage.removeItem(DEMO_KEY); } catch (e) { } location.reload(); }
    else { r.dataset.ok = 1; r.textContent = 'Emin misin? Tekrar dokun'; }
  };
}

// Bildirim izni zaten verilmişse (ör. eski sürümde), telefonu sessizce bildirim listesine kaydet.
async function registerPushToken() {
  if (!LIVE || !S.me || !vapidKey) return;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    if (!(await FB.isSupported())) return;
    const reg = await navigator.serviceWorker.ready;
    const token = await FB.getToken(FB.getMessaging(), { vapidKey, serviceWorkerRegistration: reg });
    if (token) await FB.setDoc(FB.doc(db, 'pushTokens', S.me.id), { tokens: FB.arrayUnion(token), at: Date.now() }, { merge: true });
    return token;
  } catch (e) { console.warn('push kayıt', e); throw e; }
}

async function enableNotifications() {
  if (!('Notification' in window)) return toast('Bu tarayıcı bildirimi desteklemiyor');
  if (isIOS && !isStandalone()) return toast('Önce ana ekrana ekleyip oradan aç');
  const r = await Notification.requestPermission();
  if (r !== 'granted') { toast('İzin verilmedi'); render(); return; }
  if (LIVE) {
    try {
      if (!(await FB.isSupported())) { toast('Bu cihaz bildirimi desteklemiyor'); return; }
      if (!(await registerPushToken())) throw new Error('token yok');
    } catch (e) { console.error(e); toast('Bildirim kaydı yapılamadı: ' + (e.code || e.message || '')); return; }
  }
  toast('Bildirimler açık'); closeSheet(); render();
}

/* ================= Başlangıç ================= */
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  // Yeni sürüm yüklenince sayfayı bir kez yenile (eski deneme sürümü takılı kalmasın).
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => { });
}
setTimeout(() => {
  const c = $('cover'); c.style.opacity = 0; setTimeout(() => c.remove(), 500);
  B.start().catch?.(e => { console.error(e); toast('Uygulama başlatılamadı'); });
}, 900);
