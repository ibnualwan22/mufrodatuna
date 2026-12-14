const { createHash } = require('node:crypto');

const SANTRI_COOKIE_NAME = 'santri-session';
const SESSION_CACHE_TTL_MS = 60 * 1000;

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

function buildSetCookieHeader(value, maxAgeSeconds) {
  const parts = [
    `${SANTRI_COOKIE_NAME}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  const domain = (process.env.COOKIE_DOMAIN || '').trim();
  if (domain) parts.push(`Domain=${domain}`);
  if (process.env.NODE_ENV === 'production') parts.push('Secure');
  return parts.join('; ');
}

function createSiakadAuth(options = {}) {
  const fetcher = options.fetcher || fetch;
  const sessionCache = new Map();

  const getBaseUrl = () =>
    (options.siakadUrl || process.env.SIAKAD_API_URL || 'https://siakad.markazarabiyah.site').replace(
      /\/+$/,
      '',
    );
  const getApiKey = () =>
    (options.apiKey !== undefined ? options.apiKey : process.env.SIAKAD_API_KEY || '').trim();

  async function callSiakadSessionApi(payload) {
    const apiKey = getApiKey();
    if (!apiKey) {
      throw new Error('SIAKAD_API_KEY belum dikonfigurasi di server Mufrodatuna.');
    }
    const res = await fetcher(`${getBaseUrl()}/api/external/santri/session`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  }

  async function resolveSantriFromToken(token) {
    if (!token) return null;
    const key = hashToken(token);
    const cached = sessionCache.get(key);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.santri;
    }
    try {
      const { ok, data } = await callSiakadSessionApi({ token });
      if (!ok || !data?.success || !data?.data) {
        sessionCache.delete(key);
        return null;
      }
      sessionCache.set(key, {
        santri: data.data,
        expiresAt: Date.now() + SESSION_CACHE_TTL_MS,
      });
      return data.data;
    } catch {
      return null;
    }
  }

  async function resolveSantriFromCookieHeader(cookieHeader) {
    const cookies = parseCookies(cookieHeader);
    const token = cookies[SANTRI_COOKIE_NAME];
    if (!token) return null;
    return resolveSantriFromToken(token);
  }

  async function loginWithNis(rawNis) {
    const nis = String(rawNis || '').trim();
    if (!nis) {
      const err = new Error('NIS wajib diisi.');
      err.status = 400;
      throw err;
    }
    const { ok, status, data } = await callSiakadSessionApi({ nis });
    if (!ok || !data?.success || !data?.data || !data?.sessionToken) {
      const err = new Error(data?.error || 'NIS tidak ditemukan di SIAKAD.');
      err.status = status || 401;
      throw err;
    }
    const key = hashToken(data.sessionToken);
    sessionCache.set(key, {
      santri: data.data,
      expiresAt: Date.now() + SESSION_CACHE_TTL_MS,
    });
    return { santri: data.data, sessionToken: data.sessionToken };
  }

  function invalidateCookieHeader(cookieHeader) {
    const cookies = parseCookies(cookieHeader);
    const token = cookies[SANTRI_COOKIE_NAME];
    if (token) sessionCache.delete(hashToken(token));
  }

  function requireSantri(req, res, next) {
    resolveSantriFromCookieHeader(req.headers.cookie)
      .then((santri) => {
        if (!santri) {
          return res.status(401).json({
            error: 'Silakan masuk terlebih dahulu menggunakan NIS santri.',
            code: 'UNAUTHENTICATED',
          });
        }
        req.santri = santri;
        next();
      })
      .catch(() => {
        res.status(503).json({ error: 'Gagal memverifikasi sesi santri ke SIAKAD.' });
      });
  }

  return {
    SANTRI_COOKIE_NAME,
    parseCookies,
    buildSetCookieHeader,
    resolveSantriFromToken,
    resolveSantriFromCookieHeader,
    loginWithNis,
    invalidateCookieHeader,
    requireSantri,
  };
}

module.exports = {
  SANTRI_COOKIE_NAME,
  parseCookies,
  buildSetCookieHeader,
  createSiakadAuth,
};
