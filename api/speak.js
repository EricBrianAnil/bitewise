import { speak, LANGUAGES, SPEAKERS, ApiError } from './_lib/sarvam.js';
import { handler, body, text } from './_lib/http.js';

export const POST = handler(40, async (request) => {
  const input = await body(request);
  if (!LANGUAGES.includes(input.language)) throw new ApiError(400, 'bad_request', 'That language is not available for audio.');
  const audio = await speak({
    text: text(input.text, 2400, 'The text'),
    language: input.language,
    speaker: SPEAKERS.includes(input.speaker) ? input.speaker : 'shubh',
    pace: Math.min(1.5, Math.max(0.7, Number(input.pace) || 1))
  });
  return { audio, type: 'audio/mpeg' };
});
