import { ApiError } from './sarvam.js';

// Per-instance limit. It slows down a script draining credits; it is not a hard quota.
const hits = new Map();
function limit(request, max) {
  const ip = (request.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
  const key = ip + new URL(request.url).pathname;
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < 60000);
  if (recent.length >= max) throw new ApiError(429, 'slow_down', 'That was a lot of requests. Wait a minute and try again.');
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear();
}

function sameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return;
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || new URL(request.url).host;
  if (new URL(origin).host !== host) throw new ApiError(403, 'origin', 'Requests must come from the Bitewise app.');
}

export function handler(max, run) {
  return async (request) => {
    try {
      sameOrigin(request);
      limit(request, max);
      return Response.json(await run(request));
    } catch (err) {
      if (!(err instanceof ApiError)) console.error(err);
      const known = err instanceof ApiError;
      return Response.json(
        { error: { code: known ? err.code : 'unexpected', message: known ? err.message : 'Something broke on our side. Try again.' } },
        { status: known ? err.status : 500 }
      );
    }
  };
}

export async function body(request) {
  const data = await request.json().catch(() => null);
  if (!data || typeof data !== 'object') throw new ApiError(400, 'bad_request', 'The request was empty.');
  return data;
}

export function text(value, max, label) {
  if (typeof value !== 'string' || !value.trim()) throw new ApiError(400, 'bad_request', label + ' is missing.');
  return value.trim().slice(0, max);
}
