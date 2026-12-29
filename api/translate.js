import { translate, LANGUAGES, ApiError } from './_lib/sarvam.js';
import { handler, body, text } from './_lib/http.js';

export const POST = handler(40, async (request) => {
  const input = await body(request);
  if (!LANGUAGES.includes(input.target)) throw new ApiError(400, 'bad_request', 'That language is not available.');
  if (!Array.isArray(input.texts) || !input.texts.length || input.texts.length > 4) throw new ApiError(400, 'bad_request', 'Send one to four pieces of text.');
  const texts = input.texts.map((t) => text(t, 1900, 'The text'));
  return { texts: await Promise.all(texts.map((t) => translate({ text: t, source: 'en-IN', target: input.target }))) };
});
