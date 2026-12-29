// The only file that talks to Sarvam. The key stays on the server.
const base = () => process.env.SARVAM_BASE_URL || 'https://api.sarvam.ai';

export const LANGUAGES = ['en-IN', 'hi-IN', 'bn-IN', 'gu-IN', 'kn-IN', 'ml-IN', 'mr-IN', 'od-IN', 'pa-IN', 'ta-IN', 'te-IN'];
export const SPEAKERS = ['shubh', 'ishita', 'ritu', 'aditya'];

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function call(path, init, { timeout = 50000, retries = 1 } = {}) {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new ApiError(503, 'no_key', 'This copy of Bitewise has no Sarvam key yet.');
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await fetch(base() + path, {
        ...init,
        headers: { 'api-subscription-key': key, ...init.headers },
        signal: AbortSignal.timeout(timeout)
      });
    } catch (err) {
      if (err.name === 'TimeoutError') throw new ApiError(504, 'timeout', 'Sarvam took too long to answer. Try again.');
      if (attempt < retries) { await wait(400); continue; }
      throw new ApiError(502, 'unreachable', 'Could not reach Sarvam. Try again in a moment.');
    }
    if (res.ok) return res.json();
    if ((res.status === 429 || res.status === 503) && attempt < retries) { await wait(1200); continue; }
    const detail = await res.json().catch(() => ({}));
    console.error('sarvam', path, res.status, detail?.error?.code, detail?.error?.message);
    const friendly = {
      401: 'Sarvam rejected the API key.',
      402: 'The Sarvam account is out of credits.',
      403: 'Sarvam rejected the API key.',
      429: 'Too many requests right now. Wait a few seconds and try again.'
    }[res.status] || 'Sarvam could not complete that request.';
    const error = new ApiError(res.status === 429 ? 429 : 502, 'sarvam_' + res.status, friendly);
    error.upstream = res.status;
    throw error;
  }
}

const json = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

// Finds the JSON object in a reply, even when a model wraps it in a code fence or a sentence.
export function parseJson(text) {
  const raw = String(text || '');
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) throw new ApiError(502, 'bad_json', 'The answer came back incomplete. Try again.');
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    throw new ApiError(502, 'bad_json', 'The answer came back incomplete. Try again.');
  }
}

// Turns a schema into a short outline a model can follow, such as {"title": text, "bites": [ ... ]}.
export function outline(schema) {
  if (schema.type === 'object') return '{' + Object.entries(schema.properties).map(([k, v]) => `"${k}": ${outline(v)}`).join(', ') + '}';
  if (schema.type === 'array') return `[${outline(schema.items)}, and so on]`;
  if (schema.enum) return schema.enum.map((e) => `"${e}"`).join(' or ');
  return schema.type === 'integer' ? 'whole number' : 'text';
}

// Asks for JSON and only accepts an answer that passes `accept`, which returns the cleaned value or null.
// A valid shape is not enough: in a live check, sarvam-105b with a strict schema returned one placeholder bite.
// So the outline goes in the prompt first, then the strict schema is tried, then a second model.
export async function chatJson({ system, user, schema, name, maxTokens = 6000, accept = (x) => x, onAttempt = () => {} }) {
  const main = process.env.SARVAM_CHAT_MODEL || 'sarvam-105b';
  const backup = process.env.SARVAM_BACKUP_MODEL || 'gemma4';
  const guided = `${system}\nReply with one JSON object and nothing else. Write the complete, real content for every item the task asks for. Never use placeholders. Shape:\n${outline(schema)}`;
  const attempts = [
    { model: main },
    { model: main, response_format: { type: 'json_schema', json_schema: { name, schema, strict: true } } },
    { model: backup }
  ];
  const deadline = Date.now() + 54000;
  let last;
  for (const extra of attempts) {
    const left = deadline - Date.now();
    if (left < 8000) break;
    const label = extra.model + (extra.response_format ? ' with schema' : '');
    try {
      const reply = await call('/v2/chat/completions', json({
        ...extra, temperature: 0.4, max_tokens: maxTokens,
        messages: [{ role: 'system', content: guided }, { role: 'user', content: user }]
      }), { retries: 0, timeout: left });
      const choice = reply.choices?.[0];
      const value = accept(parseJson(choice?.message?.content));
      if (value) { onAttempt(label, 'ok'); return value; }
      onAttempt(label, 'incomplete', choice?.message?.content);
      console.error('sarvam', name, label, 'incomplete answer, finish:', choice?.finish_reason);
      last = new ApiError(502, 'incomplete', 'The answer came back incomplete. Try again.');
    } catch (err) {
      onAttempt(label, err.message);
      // A bad key or an empty balance will not improve with another attempt.
      if (['no_key', 'timeout', 'sarvam_401', 'sarvam_402', 'sarvam_403', 'sarvam_429'].includes(err.code)) throw err;
      last = err;
    }
  }
  throw last || new ApiError(504, 'timeout', 'Sarvam took too long to answer. Try again.');
}

export async function speak({ text, language, speaker, pace }) {
  const reply = await call('/text-to-speech', json({
    text,
    language_code: language,
    model: process.env.SARVAM_TTS_MODEL || 'bulbul:v3',
    speaker,
    pace,
    speech_sample_rate: 24000,
    output_audio_codec: 'mp3'
  }));
  if (!reply.audios?.length) throw new ApiError(502, 'no_audio', 'No audio came back. Try again.');
  return reply.audios[0];
}

// Formal mode: the colloquial one left English words inside Hindi sentences in a live check.
// Mayura stops at 1,000 characters. Longer text goes to Sarvam Translate.
export async function translate({ text, source, target }) {
  const short = text.length <= 1000;
  const reply = await call('/translate', json({
    input: text,
    source_language_code: source,
    target_language_code: target,
    model: short ? 'mayura:v1' : 'sarvam-translate:v1',
    mode: 'formal'
  }));
  return reply.translated_text;
}

export async function transcribe(file) {
  const form = new FormData();
  form.set('file', file, 'answer.' + (Object.entries({ mp4: 'm4a', mpeg: 'mp3', ogg: 'ogg', wav: 'wav' }).find(([k]) => (file.type || '').includes(k))?.[1] || 'webm'));
  form.set('model', process.env.SARVAM_STT_MODEL || 'saaras:v4');
  form.set('mode', 'transcribe');
  form.set('language_code', 'unknown');
  const reply = await call('/speech-to-text', { method: 'POST', body: form });
  return { transcript: reply.transcript || '', language: reply.language_code || null };
}
