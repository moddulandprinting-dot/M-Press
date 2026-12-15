import { NextRequest, NextResponse } from 'next/server';
import { jwtVerify } from 'jose';

const SESSION_COOKIE = 'mpress_session';

// Static asset paths that must be reachable without a session
// (favicon, brand logo, and any common image extension).
const PUBLIC_ASSET_RE = /\.(png|jpg|jpeg|svg|ico|gif)$/;

function isPublicAssetPath(pathname: string) {
  if (pathname === '/favicon.ico') return true;
  if (pathname === '/icon.png' || pathname === '/logo-modduland.png') return true;
  return PUBLIC_ASSET_RE.test(pathname);
}

function isPublicPath(pathname: string) {
  if (
    pathname.startsWith('/login') ||
    pathname.startsWith('/api/auth') ||
    pathname.startsWith('/api/webhooks/wms') ||
    pathname.startsWith('/_next') ||
    pathname.startsWith('/public')
  ) {
    return true;
  }
  return isPublicAssetPath(pathname);
}

function getSecret() {
  if (process.env.NODE_ENV === 'production' && !process.env.AUTH_SECRET) {
    throw new Error('Konfigurasi server tidak aman: AUTH_SECRET wajib diisi di production.');
  }
  const secret = process.env.AUTH_SECRET || process.env.MPRESS_API_TOKEN || 'mpress-dev-secret-change-me';
  return new TextEncoder().encode(secret);
}

async function hasValidSession(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return false;
  try {
    await jwtVerify(token, getSecret());
    return true;
  } catch {
    return false;
  }
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Public paths (login, auth APIs, and static assets such as icons/logos)
  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  const ok = await hasValidSession(req);
  if (ok) return NextResponse.next();

  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const loginUrl = new URL('/login', req.url);
  loginUrl.searchParams.set('next', pathname);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image).*)'],
};
