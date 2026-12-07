// Cloudflare Pages Function: GET /api/thumb?url=https://...
// Devolve a imagem de preview de uma página (capa do vídeo ou og:image).
// O navegador reduz a imagem e guarda o resultado, então isto só roda ao salvar.
//
// Como baixa endereços arbitrários, exige login e bloqueia a rede interna.

const MAX_IMAGE = 5 * 1024 * 1024;
const MAX_HTML = 600_000;
const MAX_REDIRECTS = 4;
const IMAGE_TYPE = /^image\/(jpeg|png|webp|gif|avif)\b/i;
const UA = 'Mozilla/5.0 (compatible; GavetaBot/1.0)';
const PRIVATE_HOST =
  /^(localhost|0\.0\.0\.0|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$|\[?f[cd][0-9a-f]{2}:)/i;

function assertPublic(url) {
  if (!/^https?:$/.test(url.protocol)) throw new Error('protocol');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!host || PRIVATE_HOST.test(host)) throw new Error('blocked');
}

/** fetch que confere o destino de cada redirecionamento */
async function safeFetch(start, init) {
  let url = new URL(start);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    assertPublic(url);
    const r = await fetch(url, { ...init, redirect: 'manual' });
    const next = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null;
    if (!next) return { response: r, finalUrl: url };
    await r.body?.cancel().catch(() => {});
    url = new URL(next, url);
  }
  throw new Error('too many redirects');
}

function concatUint8Arrays(chunks, totalLength) {
  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

async function readLimited(response, limit, stopAt) {
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  const decoder = new TextDecoder();
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.length > limit) {
      await reader.cancel().catch(() => {});
      if (stopAt) break; // HTML: usa o que já leu
      return null; // imagem: grande demais
    }
    size += value.length;
    chunks.push(value);
    if (stopAt) {
      text += decoder.decode(value, { stream: true });
      if (stopAt.test(text)) {
        await reader.cancel().catch(() => {});
        break;
      }
    }
  }
  return concatUint8Arrays(chunks, size);
}

const OEMBED = [
  { test: /(^|\.)(youtube\.com|youtu\.be)$/i, endpoint: 'https://www.youtube.com/oembed?format=json&url=' },
  { test: /(^|\.)vimeo\.com$/i, endpoint: 'https://vimeo.com/api/oembed.json?url=' },
];

function metaImage(html) {
  for (const name of ['og:image', 'twitter:image']) {
    const n = name.replace(':', '\\:');
    const m =
      html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${n}["'][^>]*content=["']([^"']+)["']`, 'i')) ||
      html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${n}["']`, 'i'));
    if (m) return m[1].replace(/&amp;/g, '&').trim();
  }
  return null;
}

async function findImage(target, signal) {
  const provider = OEMBED.find((p) => p.test.test(target.hostname));
  if (provider) {
    const r = await fetch(provider.endpoint + encodeURIComponent(target.href), { signal });
    if (!r.ok) return null;
    return (await r.json()).thumbnail_url || null;
  }
  const { response, finalUrl } = await safeFetch(target, {
    signal,
    headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml,image/*' },
  });
  const type = response.headers.get('content-type') || '';
  if (IMAGE_TYPE.test(type)) {
    await response.body?.cancel().catch(() => {});
    return finalUrl.href; // o próprio link já é uma imagem
  }
  if (!response.ok || !response.body || !type.includes('html')) return null;
  const bytes = await readLimited(response, MAX_HTML, /<\/head>/i);
  const html = new TextDecoder().decode(bytes);
  const found = metaImage(html);
  return found ? new URL(found, finalUrl).href : null;
}

/** Confere o login do Firebase, sem precisar do SDK de servidor */
async function isLoggedIn(request, env) {
  const token = String(request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const key = env.VITE_FIREBASE_API_KEY;
  if (!token || !key) return false;
  try {
    const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idToken: token }),
    });
    return r.ok && Boolean((await r.json()).users?.length);
  } catch {
    return false;
  }
}

export async function onRequestGet({ request, env }) {
  if (!(await isLoggedIn(request, env))) {
    return Response.json({ error: 'login required' }, { status: 401 });
  }

  const rawUrl = new URL(request.url).searchParams.get('url') || '';
  let target;
  try {
    target = new URL(rawUrl);
  } catch {
    return Response.json({ error: 'invalid url' }, { status: 400 });
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    assertPublic(target);
    const imageUrl = await findImage(target, ctrl.signal);
    if (!imageUrl) return new Response(null, { status: 204 });

    const { response } = await safeFetch(imageUrl, {
      signal: ctrl.signal,
      headers: { 'user-agent': UA, accept: 'image/*' },
    });
    const type = response.headers.get('content-type') || '';
    if (!response.ok || !response.body || !IMAGE_TYPE.test(type)) {
      return new Response(null, { status: 204 });
    }
    const image = await readLimited(response, MAX_IMAGE);
    if (!image) return new Response(null, { status: 204 });

    return new Response(image, {
      status: 200,
      headers: {
        'content-type': type,
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch {
    return new Response(null, { status: 204 });
  } finally {
    clearTimeout(timer);
  }
}
