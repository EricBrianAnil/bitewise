import { news } from './_lib/feeds.js';
import { handler, body } from './_lib/http.js';

export const POST = handler(10, async (request) => {
  const input = await body(request);
  const texts = (list, max) => (Array.isArray(list) ? list : []).filter((v) => typeof v === 'string' && v.length < 500).slice(0, max);
  return news(texts(input.sources, 4), texts(input.feeds, 3));
});
