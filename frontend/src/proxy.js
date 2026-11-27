import { NextResponse } from 'next/server';
import { securityHeaders } from '../../backend/security.js';

export function proxy(request) {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(18))).toString('base64');
  const values = securityHeaders(nonce, process.env.NODE_ENV === 'development');
  const headers = new Headers(request.headers);
  headers.set('Content-Security-Policy', values['Content-Security-Policy']);
  const response = NextResponse.next({ request: { headers } });
  for (const [name, value] of Object.entries(values)) response.headers.set(name, value);
  return response;
}
export const config = {
  matcher: [
    '/((?!api(?:/|$)|health(?:/|$)|_next/static|_next/image|favicon.ico|.*\\.(?:js|css|png|jpg|svg|ico)$).*)',
  ],
};
