async function send(path, init) {
  let res;
  try { res = await fetch('/api/' + path, init); } catch { throw Object.assign(new Error('You seem to be offline. Check your connection and try again.'), { code: 'offline' }); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error?.message || 'That did not work. Try again.'), { code: data.error?.code || 'failed' });
  return data;
}
const post = (path, body) => send(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const generate = (kind, input) => post('generate', { kind, ...input });
export const getNews = (sources, feeds) => post('news', { sources, feeds });
export const transcribe = (blob) => send('transcribe', { method: 'POST', headers: { 'Content-Type': blob.type || 'audio/webm' }, body: blob });
export const health = () => send('health').then((h) => h.live, () => false);

const memo = new Map();
const once = (key, run) => {
  if (!memo.has(key)) memo.set(key, run().catch((err) => { memo.delete(key); throw err; }));
  return memo.get(key);
};
export const translate = (texts, target) => once('t' + target + texts.join('|'), () => post('translate', { texts, target }).then((r) => r.texts));
export const speak = (text, language, speaker, pace) => once('s' + language + speaker + pace + text, () =>
  post('speak', { text, language, speaker, pace }).then((r) => {
    const bytes = Uint8Array.from(atob(r.audio), (c) => c.charCodeAt(0));
    return URL.createObjectURL(new Blob([bytes], { type: r.type }));
  }));

export const LANGUAGES = [
  ['en-IN', 'English'], ['hi-IN', 'हिन्दी'], ['bn-IN', 'বাংলা'], ['gu-IN', 'ગુજરાતી'], ['kn-IN', 'ಕನ್ನಡ'], ['ml-IN', 'മലയാളം'],
  ['mr-IN', 'मराठी'], ['od-IN', 'ଓଡ଼ିଆ'], ['pa-IN', 'ਪੰਜਾਬੀ'], ['ta-IN', 'தமிழ்'], ['te-IN', 'తెలుగు']
];
