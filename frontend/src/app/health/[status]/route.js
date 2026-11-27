import { handleVercelRequest } from '../../../../../backend/vercel-handler.js';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export { handleVercelRequest as GET };
