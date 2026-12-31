import crypto from 'node:crypto';
import { env } from '../config/env';
import { AppError } from './appError';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH_BYTES = 12;
const KEY_LENGTH_BYTES = 32;
const ENCRYPTED_PREFIX = 'enc:v1:';

function parseEncryptionKey(keyHex: string): Buffer {
  if (!/^[0-9a-fA-F]{64}$/.test(keyHex)) {
    throw new AppError('Invalid encryption key configuration', 500);
  }
  const keyBuffer = Buffer.from(keyHex, 'hex');
  if (keyBuffer.length !== KEY_LENGTH_BYTES) {
    throw new AppError('Invalid encryption key length', 500);
  }
  return keyBuffer;
}

export function isEncryptedPayload(value: string): boolean {
  return value.startsWith(ENCRYPTED_PREFIX);
}

export function encryptSecret(
  plaintext: string,
  keyHex: string = env.ENVIRONMENT_ENCRYPTION_KEY
): string {
  const key = parseEncryptionKey(keyHex);
  const iv = crypto.randomBytes(IV_LENGTH_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [
    ENCRYPTED_PREFIX + iv.toString('base64'),
    authTag.toString('base64'),
    encrypted.toString('base64'),
  ].join(':');
}

export function decryptSecret(
  payload: string,
  keyHex: string = env.ENVIRONMENT_ENCRYPTION_KEY
): string {
  const key = parseEncryptionKey(keyHex);

  if (!isEncryptedPayload(payload)) {
    throw new AppError('Invalid encrypted secret format', 500);
  }

  const withoutPrefix = payload.slice(ENCRYPTED_PREFIX.length);
  const parts = withoutPrefix.split(':');
  if (parts.length !== 3) {
    throw new AppError('Malformed encrypted secret payload', 500);
  }

  const [ivB64, authTagB64, ciphertextB64] = parts;

  try {
    const iv = Buffer.from(ivB64, 'base64');
    const authTag = Buffer.from(authTagB64, 'base64');
    const ciphertext = Buffer.from(ciphertextB64, 'base64');

    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);

    return decrypted.toString('utf8');
  } catch {
    throw new AppError('Failed to decrypt secret variable', 500);
  }
}
