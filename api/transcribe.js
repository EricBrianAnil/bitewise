import { transcribe, ApiError } from './_lib/sarvam.js';
import { handler } from './_lib/http.js';

export const POST = handler(12, async (request) => {
  const type = (request.headers.get('content-type') || '').split(';')[0];
  if (!type.startsWith('audio/')) throw new ApiError(400, 'bad_request', 'Send an audio recording.');
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength < 800) throw new ApiError(400, 'too_short', 'That recording was empty. Hold on a little longer.');
  if (bytes.byteLength > 4_000_000) throw new ApiError(413, 'too_long', 'Keep it under 30 seconds.');
  const heard = await transcribe(new Blob([bytes], { type }));
  if (!heard.transcript.trim()) throw new ApiError(422, 'silent', 'No words were heard. Move closer to the mic and try again.');
  return heard;
});
