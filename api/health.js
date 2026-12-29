export function GET() {
  return Response.json({ live: Boolean(process.env.SARVAM_API_KEY) }, { headers: { 'Cache-Control': 'no-store' } });
}
