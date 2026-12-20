// Red Deers bildirim servisi (Cloudflare Worker, ücretsiz plan).
// Uygulama buraya "şu kişilere bildirim gönder" der; servis kimliği doğrular ve
// Firebase Cloud Messaging ile telefonlara bildirim yollar.
//
// Cloudflare'de tanımlanacak gizli değişkenler (Settings > Variables > Secrets):
//   FIREBASE_PROJECT_ID   : Firebase proje kimliği (ör. red-deers-12345)
//   SA_CLIENT_EMAIL       : servis hesabı JSON'undaki client_email
//   SA_PRIVATE_KEY        : servis hesabı JSON'undaki private_key (BEGIN/END satırları dahil)
//   ALLOWED_ORIGIN        : https://erengul22.github.io

const STAFF = ['coach', 'admin'];
const APPROVED = ['player', 'coach', 'admin'];

export default {
  async fetch(req, env) {
    const cors = {
      'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '86400'
    };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'POST') return json({ error: 'POST bekleniyor' }, 405, cors);
    try {
      const idToken = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
      const uid = await verifyIdToken(idToken, env.FIREBASE_PROJECT_ID);
      const body = await req.json();
      const title = String(body.title || 'Red Deers').slice(0, 80);
      const text = String(body.body || '').slice(0, 300);
      const target = String(body.target || 'staff');

      const access = await googleToken(env);
      const sender = await getDoc(env, access, `users/${uid}`);
      const role = sender && sender.role;

      // Kim kime gönderebilir:
      //  - onay bekleyen kişi: sadece yöneticilere "yeni kayıt" bildirimi
      //  - onaylı oyuncu: koç ve yöneticilere
      //  - koç / yönetici: herkese ya da tek bir kişiye
      let recipients;
      if (target === 'admins') {
        if (!sender) throw httpErr(403, 'Profil yok');
        recipients = await usersWithRoles(env, access, ['admin']);
      } else if (target === 'staff') {
        if (!APPROVED.includes(role)) throw httpErr(403, 'Onaylı değil');
        recipients = await usersWithRoles(env, access, STAFF);
      } else if (target === 'all') {
        if (!STAFF.includes(role)) throw httpErr(403, 'Yetki yok');
        recipients = await usersWithRoles(env, access, APPROVED);
      } else if (target.startsWith('user:')) {
        if (!STAFF.includes(role)) throw httpErr(403, 'Yetki yok');
        recipients = [target.slice(5)];
      } else throw httpErr(400, 'Bilinmeyen hedef');

      recipients = recipients.filter(r => r !== uid);
      let sent = 0;
      for (const r of recipients) {
        const t = await getDoc(env, access, `pushTokens/${r}`);
        const tokens = (t && t.tokens) || [];
        for (const tok of tokens) {
          const ok = await sendFcm(env, access, tok, title, text);
          if (ok) sent++;
        }
      }
      return json({ ok: true, sent }, 200, cors);
    } catch (e) {
      return json({ error: e.message || 'hata' }, e.status || 500, cors);
    }
  }
};

function json(o, status, headers) {
  return new Response(JSON.stringify(o), { status, headers: { ...headers, 'Content-Type': 'application/json' } });
}
function httpErr(status, message) { const e = new Error(message); e.status = status; return e; }

// ---- Firebase giriş anahtarını (ID token) doğrula ----
let jwkCache = { keys: null, exp: 0 };
async function verifyIdToken(token, projectId) {
  if (!token) throw httpErr(401, 'Giriş gerekli');
  const [h, p, s] = token.split('.');
  if (!s) throw httpErr(401, 'Geçersiz anahtar');
  const header = JSON.parse(b64urlDecodeStr(h));
  const payload = JSON.parse(b64urlDecodeStr(p));
  const now = Math.floor(Date.now() / 1000);
  if (header.alg !== 'RS256') throw httpErr(401, 'Geçersiz anahtar');
  if (payload.aud !== projectId || payload.iss !== `https://securetoken.google.com/${projectId}`) throw httpErr(401, 'Yanlış proje');
  if (payload.exp < now || payload.iat > now + 300 || !payload.sub) throw httpErr(401, 'Süresi dolmuş');
  if (!jwkCache.keys || jwkCache.exp < Date.now()) {
    const r = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
    jwkCache = { keys: (await r.json()).keys, exp: Date.now() + 3600e3 };
  }
  const jwk = jwkCache.keys.find(k => k.kid === header.kid);
  if (!jwk) throw httpErr(401, 'Anahtar bulunamadı');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlDecode(s), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) throw httpErr(401, 'İmza geçersiz');
  return payload.sub;
}

// ---- Servis hesabıyla Google erişim anahtarı al ----
let accessCache = { token: null, exp: 0 };
async function googleToken(env) {
  if (accessCache.token && accessCache.exp > Date.now() + 60e3) return accessCache.token;
  const now = Math.floor(Date.now() / 1000);
  const header = b64urlEncodeStr(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64urlEncodeStr(JSON.stringify({
    iss: env.SA_CLIENT_EMAIL,
    scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600
  }));
  // Yapıştırırken fazladan tırnak, \n ya da "private_key": gelse bile sadece anahtarın kendisini al.
  const raw = String(env.SA_PRIVATE_KEY || '').replace(/\\n/g, '\n');
  const m = raw.match(/BEGIN PRIVATE KEY-----([\s\S]*?)-----END/);
  const pem = (m ? m[1] : raw).replace(/[^A-Za-z0-9+/=]/g, '');
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claim}`));
  const jwt = `${header}.${claim}.${b64urlEncode(new Uint8Array(sig))}`;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${jwt}`
  });
  const d = await r.json();
  if (!d.access_token) throw httpErr(500, 'Google erişimi alınamadı');
  accessCache = { token: d.access_token, exp: Date.now() + d.expires_in * 1000 };
  return d.access_token;
}

// ---- Firestore (REST) ----
const fsBase = env => `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
async function getDoc(env, access, path) {
  const r = await fetch(`${fsBase(env)}/${path}`, { headers: { Authorization: `Bearer ${access}` } });
  if (r.status === 404) return null;
  if (!r.ok) throw httpErr(500, 'Veritabanı okunamadı');
  return decodeFields((await r.json()).fields || {});
}
async function usersWithRoles(env, access, roles) {
  const r = await fetch(`${fsBase(env)}:runQuery`, {
    method: 'POST', headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery: {
      from: [{ collectionId: 'users' }],
      where: { fieldFilter: { field: { fieldPath: 'role' }, op: 'IN',
        value: { arrayValue: { values: roles.map(x => ({ stringValue: x })) } } } },
      select: { fields: [{ fieldPath: 'role' }] }
    } })
  });
  const rows = await r.json();
  return rows.filter(x => x.document).map(x => x.document.name.split('/').pop());
}
function decodeFields(f) {
  const o = {};
  for (const [k, v] of Object.entries(f)) o[k] = decodeVal(v);
  return o;
}
function decodeVal(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decodeVal);
  if ('mapValue' in v) return decodeFields(v.mapValue.fields || {});
  return null;
}

// ---- Bildirim gönder (FCM HTTP v1) ----
async function sendFcm(env, access, token, title, body) {
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/messages:send`, {
    method: 'POST', headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: {
      token,
      data: { title, body },
      webpush: { headers: { Urgency: 'high', TTL: '86400' } }
    } })
  });
  return r.ok;
}

// ---- base64url yardımcıları ----
function b64urlDecode(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }
function b64urlDecodeStr(s) { return new TextDecoder().decode(b64urlDecode(s)); }
function b64urlEncode(bytes) { let s = ''; bytes.forEach(b => s += String.fromCharCode(b)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function b64urlEncodeStr(str) { return b64urlEncode(new TextEncoder().encode(str)); }
