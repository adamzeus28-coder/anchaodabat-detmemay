/**
 * Zeuss Baccarat Proxy Worker
 * Tự động xử lý response encrypted (AES-256-GCM) + plain JSON
 */

const UPSTREAM = 'http://tools.c17tools.com/?api_proxy=1&page=sexy_baccarat_prediction';

// ⚠️ KEY GIẢI MÃ — thay bằng key thật nếu mày có
// Nếu không có key, để trống → Worker sẽ trả nguyên response encrypted
const DECRYPT_KEY_B64 = ''; // Ví dụ: 'base64_32bytes_key_here'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};

/* ═══════ BASE64URL HELPERS ═══════ */
function b64urlToUint8(str) {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function uint8ToB64url(u8) {
  let bin = '';
  for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/* ═══════ GIẢI MÃ AES-256-GCM ═══════ */
async function decryptAesGcm(encrypted, keyB64) {
  // 1. Decode các thành phần
  const iv = b64urlToUint8(encrypted.iv);
  const tag = b64urlToUint8(encrypted.tag);
  const ct = b64urlToUint8(encrypted.data);
  const keyBuf = b64urlToUint8(keyB64);

  if (keyBuf.length !== 32) {
    throw new Error('Key phải 32 bytes (AES-256), nhận được ' + keyBuf.length);
  }

  // 2. Import key
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBuf,
    { name: 'AES-GCM' },
    false,
    ['decrypt']
  );

  // 3. Gộp ciphertext + tag (AES-GCM cần tag ở cuối)
  const combined = new Uint8Array(ct.length + tag.length);
  combined.set(ct, 0);
  combined.set(tag, ct.length);

  // 4. Decrypt
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv },
    cryptoKey,
    combined
  );

  // 5. Parse JSON
  const text = new TextDecoder().decode(plainBuf);
  return JSON.parse(text);
}

/* ═══════ XỬ LÝ RESPONSE ═══════ */
async function processResponse(txt, keyB64) {
  let parsed;
  try {
    parsed = JSON.parse(txt);
  } catch (e) {
    return { ok: false, error: 'invalid json from upstream', raw: txt.slice(0, 200) };
  }

  // Kiểm tra có phải encrypted không
  if (parsed && parsed.encrypted === true) {
    // Response encrypted
    if (!keyB64) {
      // Không có key → trả nguyên encrypted cho client
      return {
        ok: false,
        encrypted: true,
        error: 'encrypted response but no key configured',
        raw: parsed,
        note: 'Cấu hình DECRYPT_KEY_B64 trong Worker để giải mã'
      };
    }

    try {
      const decrypted = await decryptAesGcm(parsed, keyB64);
      // Đảm bảo có success field
      if (decrypted && typeof decrypted === 'object') {
        decrypted._decrypted = true;
        decrypted._decrypted_at = Date.now();
      }
      return { ok: true, data: decrypted };
    } catch (e) {
      return {
        ok: false,
        encrypted: true,
        error: 'decrypt failed: ' + e.message,
        raw: parsed
      };
    }
  }

  // Plain JSON
  if (parsed && parsed.success === true) {
    return { ok: true, data: parsed };
  }

  // JSON khác
  return { ok: false, error: 'unexpected response', data: parsed };
}

/* ═══════ WORKER ENTRY ═══════ */
export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    try {
      const url = new URL(request.url);
      const KEY = (env && env.DECRYPT_KEY_B64) || DECRYPT_KEY_B64;

      // Endpoint /health
      if (url.pathname === '/health') {
        return new Response(JSON.stringify({
          ok: true,
          service: 'zeuss-baccarat-proxy',
          has_key: !!KEY,
          upstream: (env && env.UPSTREAM_URL) || UPSTREAM,
          time: new Date().toISOString()
        }), { status: 200, headers: CORS });
      }

      // Endpoint /decrypt-test — test key với sample response
      if (url.pathname === '/decrypt-test') {
        const sample = {
          encrypted: true,
          v: 1,
          alg: 'AES-256-GCM',
          ts: 1797258107,
          iv: 'N0d6p9NUXv-Ql03x',
          tag: 'sqDx6ROGy2DTYUjFoi4OUA',
          sig: '6f5af3409e76de152dc0c07970c79d21e7a51dbf47dd4908ccb9cff432eff1c9',
          data: 'cqqDbxSNe5iW5pNFnKdaPT5YC51Hkg9egEQWBjCyuRqo8r1loo4LmNkBH00o40b0vkgTUfcUaZzP_4_WQRO_a4oozcS6b8m1QrdKYc5lnktZReH0YpZIFQWLZNurxp8HgZkG-pzhhKDi1sV5lLBhrXox'
        };
        if (!KEY) {
          return new Response(JSON.stringify({
            ok: false,
            error: 'no key configured',
            hint: 'Set DECRYPT_KEY_B64 trong wrangler.toml hoặc env'
          }), { status: 200, headers: CORS });
        }
        try {
          const r = await decryptAesGcm(sample, KEY);
          return new Response(JSON.stringify({
            ok: true,
            decrypted: r
          }), { status: 200, headers: CORS });
        } catch (e) {
          return new Response(JSON.stringify({
            ok: false,
            error: e.message
          }), { status: 200, headers: CORS });
        }
      }

      // Proxy endpoint chính
      const upstreamUrl = ((env && env.UPSTREAM_URL) || UPSTREAM) + '&t=' + Date.now();

      const res = await fetch(upstreamUrl, {
        method: 'GET',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Accept': 'application/json, text/plain, */*',
          'Referer': 'http://tools.c17tools.com/',
          'Origin': 'http://tools.c17tools.com',
        },
      });

      const txt = await res.text();
      const processed = await processResponse(txt, KEY);

      if (processed.ok) {
        return new Response(JSON.stringify(processed.data), {
          status: 200,
          headers: {
            ...CORS,
            'X-Encrypted': '0',
            'X-Decrypted': processed.data && processed.data._decrypted ? '1' : '0',
            'X-Upstream-Status': String(res.status),
          },
        });
      }

      // Lỗi hoặc encrypted không giải mã được
      return new Response(JSON.stringify(processed), {
        status: processed.encrypted ? 422 : 500,
        headers: {
          ...CORS,
          'X-Encrypted': processed.encrypted ? '1' : '0',
          'X-Upstream-Status': String(res.status),
        },
      });

    } catch (err) {
      return new Response(JSON.stringify({
        ok: false,
        error: err.message || 'Proxy error',
        upstream: UPSTREAM,
      }), { status: 500, headers: CORS });
    }
  },
};
