import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { repository as repo } from '../repository.js';
import { DEFAULT_SETTINGS } from '../settings.js';

const google = new OAuth2Client();
const lifetime = 7 * 24 * 60 * 60;
const hash = (token) => createHash('sha256').update(token).digest('hex');
const failure = (message, status = 401) => Object.assign(new Error(message), { status });
export function cookieValue(req, name) {
  return (
    req.headers.cookie
      ?.split(';')
      .map((c) => c.trim())
      .find((c) => c.startsWith(`${name}=`))
      ?.slice(name.length + 1) || ''
  );
}
function setCookie(res, value) {
  const current = res.getHeader('Set-Cookie') || [];
  res.setHeader('Set-Cookie', [...(Array.isArray(current) ? current : [current]), value]);
}
function cookie(req, name, value, age) {
  return `${name}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${process.env.NODE_ENV === 'production' || req.socket.encrypted ? '; Secure' : ''}`;
}
export async function authConfig(req, res, clientId = process.env.GOOGLE_CLIENT_ID) {
  if (!clientId) return { configured: false, clientId: null };
  const nonce = randomBytes(32).toString('base64url');
  await repo.challenge(hash(nonce), Date.now() + 10 * 60 * 1000);
  setCookie(res, cookie(req, 'api_login_nonce', nonce, 600));
  return { configured: true, clientId, nonce };
}
export async function sessionUser(req) {
  const token = cookieValue(req, 'api_session');
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? repo.session(hash(token)) : null;
}
export async function verifyGoogleCredential(credential, clientId) {
  const ticket = await google.verifyIdToken({ idToken: credential, audience: clientId });
  return ticket.getPayload();
}
export async function signInGoogle(req, res, data, options = {}) {
  const clientId = options.clientId ?? process.env.GOOGLE_CLIENT_ID;
  if (!clientId) throw failure('Google нэвтрэлтийн Client ID тохируулаагүй байна.', 503);
  const nonce = cookieValue(req, 'api_login_nonce');
  if (!/^[A-Za-z0-9_-]{43}$/.test(nonce) || !(await repo.hasChallenge(hash(nonce))))
    throw failure('Нэвтрэх хүсэлт дууссан эсвэл хүчингүй. Хуудсаа шинэчлээд дахин оролдоорой.');
  if (typeof data.credential !== 'string' || data.credential.length > 16000)
    throw failure('Google credential буруу байна.', 400);
  let payload;
  try {
    payload = await (options.verify || verifyGoogleCredential)(data.credential, clientId);
  } catch {
    throw failure('Google нэвтрэлтийг баталгаажуулж чадсангүй. Дахин оролдоорой.');
  }
  const nonceMatches =
    typeof payload?.nonce === 'string' &&
    Buffer.byteLength(payload.nonce) === Buffer.byteLength(nonce) &&
    timingSafeEqual(Buffer.from(payload.nonce), Buffer.from(nonce));
  if (
    !payload?.sub ||
    typeof payload.sub !== 'string' ||
    payload.aud !== clientId ||
    !['accounts.google.com', 'https://accounts.google.com'].includes(payload.iss) ||
    !Number.isFinite(payload.exp) ||
    payload.exp * 1000 <= Date.now() ||
    !nonceMatches ||
    payload.email_verified !== true ||
    typeof payload.email !== 'string'
  )
    throw failure('Google нэвтрэх мэдээлэл хүчингүй байна.');
  const token = randomBytes(32).toString('base64url');
  const result = await repo.transaction(async () => {
    if (!(await repo.consumeChallenge(hash(nonce))))
      throw failure('Энэ нэвтрэх хүсэлтийг аль хэдийн ашигласан байна.');
    const account = await repo.upsertGoogleUser({
      sub: payload.sub,
      email: payload.email.slice(0, 320),
      name: String(payload.name || payload.email).slice(0, 140),
    });
    if (account.created)
      await repo.saveSettings(
        account.user.id,
        { ...DEFAULT_SETTINGS, onboardingComplete: false },
        0,
      );
    const previous = cookieValue(req, 'api_session');
    if (previous) await repo.revokeSession(hash(previous));
    await repo.createSession(hash(token), account.user.id, Date.now() + lifetime * 1000);
    await repo.claimLegacy(cookieValue(req, 'planner_session'), account.user.id);
    return account;
  });
  setCookie(res, cookie(req, 'api_session', token, lifetime));
  setCookie(res, cookie(req, 'api_login_nonce', '', 0));
  setCookie(res, cookie(req, 'planner_session', '', 0));
  return {
    user: { id: result.user.id, name: result.user.name, email: result.user.email },
    created: result.created,
  };
}
export async function signOut(req, res) {
  const token = cookieValue(req, 'api_session');
  if (token) await repo.revokeSession(hash(token));
  setCookie(res, cookie(req, 'api_session', '', 0));
}
