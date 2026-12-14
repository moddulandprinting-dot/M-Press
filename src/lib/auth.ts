import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';

export const SESSION_COOKIE = 'mpress_session';

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'HOD' | 'OPERATOR' | 'FAT';
};

function getSecret() {
  const secret = process.env.AUTH_SECRET || process.env.MPRESS_API_TOKEN || 'mpress-dev-secret-change-me';
  return new TextEncoder().encode(secret);
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export async function signSession(user: SessionUser) {
  return await new SignJWT({ user })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('8h')
    .sign(getSecret());
}

export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret());
    return (payload.user as SessionUser) || null;
  } catch {
    return null;
  }
}

export async function getSession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export async function requireSession(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) {
    throw new Error('UNAUTHORIZED');
  }
  return session;
}

export function canAccess(role: SessionUser['role'], action: string) {
  const map: Record<string, SessionUser['role'][]> = {
    SIMULATE_WMS_PO: ['ADMIN', 'HOD'],
    ASSIGN_SPK: ['HOD', 'ADMIN'],
    START_PRODUCTION: ['OPERATOR', 'ADMIN', 'HOD'],
    FINISH_TO_RACK: ['OPERATOR', 'ADMIN', 'HOD'],
    CREATE_INVOICE: ['FAT', 'ADMIN'],
    SUBMIT_STOCK_OPNAME: ['OPERATOR', 'HOD', 'ADMIN'],
    HOLD_PRODUCTION: ['HOD', 'ADMIN', 'OPERATOR'],
    RESUME_PRODUCTION: ['HOD', 'ADMIN'],
    DELIVER_ORDER: ['HOD', 'ADMIN'],
    CREATE_SO_SESSION: ['HOD', 'ADMIN', 'OPERATOR'],
    APPROVE_SO: ['HOD', 'ADMIN'],
    UPDATE_MACHINE_STATUS: ['HOD', 'ADMIN', 'OPERATOR'],
    PURCHASE_MATERIAL: ['FAT', 'ADMIN'],
    PAY_INVOICE: ['FAT', 'ADMIN'],
  };
  const allowed = map[action];
  if (!allowed) return false;
  return allowed.includes(role);
}
