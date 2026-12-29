import { startMock } from '../tests/mock-sarvam.js';
import { start } from './dev.js';
const m = await startMock(); process.env.SARVAM_BASE_URL = m.url; process.env.SARVAM_API_KEY='k'; await start(Number(process.env.PORT) || 3111); console.log('Bitewise with a pretend Sarvam is on http://localhost:' + (process.env.PORT || 3111));
