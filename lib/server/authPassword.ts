import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);

const KEYLEN = 64;

export async function hashPassword(plain: string, saltHex?: string): Promise<{ salt: string; hash: string }> {
  const salt = saltHex ?? randomBytes(16).toString('hex');
  const derived = (await scryptAsync(plain, salt, KEYLEN)) as Buffer;
  return { salt, hash: derived.toString('hex') };
}

export async function verifyPassword(plain: string, salt: string, hashHex: string): Promise<boolean> {
  try {
    const derived = (await scryptAsync(plain, salt, KEYLEN)) as Buffer;
    const expected = Buffer.from(hashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}
