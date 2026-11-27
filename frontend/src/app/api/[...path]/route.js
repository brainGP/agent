import { handleVercelRequest } from '../../../../../backend/vercel-handler.js';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
export {
  handleVercelRequest as GET,
  handleVercelRequest as POST,
  handleVercelRequest as PUT,
  handleVercelRequest as PATCH,
  handleVercelRequest as DELETE,
};
