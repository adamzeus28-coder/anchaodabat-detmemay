/**
 * Zeuss Baccarat Proxy Worker
 * Proxy API tools.c17tools.com để tránh CORS + mixed-content
 */

const UPSTREAM = 'http://tools.c17tools.com/?api_proxy=1&page=sexy_baccarat_prediction';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    try {
      const url = new URL(request.url);

      if (url.pathname === '/health') {
        return new Response(JSON.stringify({
          ok: true,
          service: 'zeuss-baccarat-proxy',
          upstream: env.UPSTREAM_URL || UPSTREAM,
          time: new Date().toISOString()
        }), { status: 200, headers: CORS });
      }

      const upstreamUrl = (env.UPSTREAM_URL || UPSTREAM) + '&t=' + Date.now();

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

      let ok = false;
      try {
        const j = JSON.parse(txt);
        ok = j && j.success === true;
      } catch (e) { /* not json */ }

      return new Response(txt, {
        status: res.status,
        headers: {
          ...CORS,
          'X-Proxy-Ok': ok ? '1' : '0',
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
