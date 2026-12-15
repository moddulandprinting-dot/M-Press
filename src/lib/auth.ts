import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';

export const SESSION_COOKIE = 'mpress_session';

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'HOD' | 'OPERATOR' | 'FAT' | 'STAFF_ADMIN';
};

function getSecret() {
  assertAuthSecretConfigured();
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

function assertAuthSecretConfigured() {
  if (process.env.NODE_ENV === 'production' && !process.env.AUTH_SECRET) {
    throw new Error('Konfigurasi server tidak aman: AUTH_SECRET wajib diisi di production.');
  }
}

export function canAccess(role: SessionUser['role'], action: string) {
  if (role === 'ADMIN') return true; // God Mode: ADMIN has full access to all actions

  const map: Record<string, SessionUser['role'][]> = {
    SIMULATE_WMS_PO: ['HOD'],
    ASSIGN_SPK: ['HOD'],
    START_PRODUCTION: ['OPERATOR', 'HOD'],
    FINISH_TO_RACK: ['OPERATOR', 'HOD'],
    FINISH_STAGE_CONTINUE: ['OPERATOR', 'HOD'],
    CREATE_INVOICE: ['FAT'],
    SUBMIT_STOCK_OPNAME: ['OPERATOR', 'HOD'],
    HOLD_PRODUCTION: ['HOD', 'OPERATOR'],
    RESUME_PRODUCTION: ['HOD'],
    DELIVER_ORDER: ['HOD', 'STAFF_ADMIN'],
    CREATE_CUSTOMER_ORDER: ['STAFF_ADMIN', 'HOD'],
    CONFIRM_ORDER_ALLOCATION: ['STAFF_ADMIN', 'HOD'],
    PACK_ORDER: ['STAFF_ADMIN', 'HOD'],
    CREATE_INTERNAL_STOCK_ORDER: ['HOD'],
    APPROVE_QC: ['HOD'],
    REJECT_QC: ['HOD'],
    UPDATE_ORDER_PRE_SPK: ['HOD'],
    REASSIGN_SPK: ['HOD'],
    CANCEL_SPK: ['HOD'],
    CREATE_SO_SESSION: ['HOD', 'OPERATOR'],
    APPROVE_SO: ['HOD'],
    UPDATE_MACHINE_STATUS: ['HOD', 'OPERATOR'],
    PURCHASE_MATERIAL: ['FAT'],
    PAY_INVOICE: ['FAT'],
    PAY_PURCHASE: ['FAT'],
    CREATE_MANUAL_JOURNAL: ['FAT'],
  };
  const allowed = map[action];
  if (!allowed) return false;
  return allowed.includes(role);
}


