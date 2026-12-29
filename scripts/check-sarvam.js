// Makes one small real call to each Sarvam product Bitewise uses. Run: npm run check
import { existsSync, writeFileSync } from 'node:fs';
if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const { chatJson, speak, translate, transcribe } = await import('../api/_lib/sarvam.js');
const { prompts, schemas, accept } = await import('../api/_lib/prompts.js');

let failed = 0;
async function check(name, run) {
  const start = Date.now();
  try {
    console.log('PASS ', name, await run(), `${((Date.now() - start) / 1000).toFixed(1)}s`);
  } catch (err) {
    failed++;
    console.log('FAIL ', name, err.code || '', err.message);
  }
}

let audio;
await check('Translate  mayura:v1', () => translate({ text: 'Small steps every day add up.', source: 'en-IN', target: 'hi-IN' }));
await check('Voice      bulbul:v3', async () => {
  audio = await speak({ text: 'Reading a little every day adds up over a year.', language: 'en-IN', speaker: 'shubh', pace: 1 });
  writeFileSync('check-voice.mp3', Buffer.from(audio, 'base64'));
  return 'saved check-voice.mp3';
});
await check('Voice 2    ishita', async () => { await speak({ text: 'नमस्ते', language: 'hi-IN', speaker: 'ishita', pace: 1 }); return 'ok'; });
await check('Speech     saaras:v4', async () => {
  if (!audio) throw new Error('skipped, there was no audio to send');
  return (await transcribe(new Blob([Buffer.from(audio, 'base64')], { type: 'audio/mpeg' }))).transcript;
});
// These use the same acceptance rules as the app, so a thin or placeholder answer fails here too.
const ask = (name, prompt, maxTokens) => chatJson({ ...prompt, name, schema: schemas[name], accept: accept[name], maxTokens,
  onAttempt: (model, result, raw) => { console.log('      ', name, 'via', model + ':', result); if (raw) console.log('       got:', raw.slice(0, 400)); } });
let piece;
await check('Bites', async () => {
  piece = await ask('piece', prompts.pieceAbout('Why the sky is blue'), 7000);
  return `"${piece.title}", ${piece.bites.length} bites, ${piece.quiz.length} questions\n       sample: ${piece.bites[0].title}. ${piece.bites[0].body}\n      `;
});
await check('Route', async () => { const r = await ask('route', prompts.route('Rust', 'a complete beginner'), 4000); return r.steps.map((s) => s.title).join(' > '); });
await check('Marking', async () => {
  if (!piece) throw new Error('skipped, there were no bites to mark against');
  const g = await ask('grade', prompts.grade(piece.bites[0], 'I think the sky is blue because of the sea.'), 2500);
  return `${g.score}/3. ${g.got} ${g.missed}`;
});
await check('Quiz', async () => {
  if (!piece) throw new Error('skipped, there were no bites to ask about');
  return `${(await ask('quiz', prompts.quiz(piece.bites.map((b) => ({ ...b, piece: piece.title }))), 4000)).length} questions`;
});
const { SHELF } = await import('../public/js/shelf.js');
await check('Chapter', async () => {
  const paras = SHELF[0].bites.flatMap((b) => [b.title, b.body, b.deeper]);
  const c = await chatJson({ ...prompts.chapter({ title: SHELF[0].title, by: SHELF[0].by, chapter: 'Test chapter', paras }), name: 'chapter', schema: schemas.chapter, accept: accept.chapter(paras.length), maxTokens: 7000, onAttempt: (model, result) => console.log('       chapter via', model + ':', result) });
  return `${c.bites.length} bites, linked to paragraphs ${c.bites.map((b) => b.from).join(', ')}, ${c.quiz.length} questions`;
});
const { news } = await import('../api/_lib/feeds.js');
await check('News', async () => { const got = await news(['world', 'space'], []); if (!got.items.length) throw new Error('no stories came back'); return `${got.items.length} stories, ${got.items.filter((i) => i.ai).length} shortened by AI, failed: ${got.failed.join(', ') || 'none'}\n       sample: ${got.items[0].title}. ${got.items[0].body}\n      `; });
console.log(failed ? `\n${failed} failed. Fix these before you deploy.` : '\nAll good.');
process.exit(failed ? 1 : 0);
