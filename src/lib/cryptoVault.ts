// Zero-knowledge client-side AES-256-GCM encryption via Web Crypto API

const PBKDF2_ITERATIONS = 210_000;
const VERIFIER_PLAINTEXT = 'SMARTDESK_VAULT_VERIFIED_V1';

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function generateSaltBase64(): string {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  return toBase64(salt);
}

export async function deriveVaultKey(passphrase: string, saltBase64: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  const saltBytes = fromBase64(saltBase64);
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptPayload(
  key: CryptoKey,
  plaintext: string
): Promise<{ ciphertext: string; iv: string }> {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const enc = new TextEncoder();
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    key,
    enc.encode(plaintext)
  );
  return {
    ciphertext: toBase64(new Uint8Array(encrypted)),
    iv: toBase64(iv),
  };
}

export async function decryptPayload(
  key: CryptoKey,
  ciphertextBase64: string,
  ivBase64: string
): Promise<string> {
  const iv = fromBase64(ivBase64);
  const cipherBytes = fromBase64(ciphertextBase64);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    key,
    cipherBytes.buffer as ArrayBuffer
  );
  return new TextDecoder().decode(decrypted);
}

export async function createVaultVerifier(passphrase: string): Promise<{
  salt: string;
  verifier: string;
}> {
  const salt = generateSaltBase64();
  const key = await deriveVaultKey(passphrase, salt);
  const { ciphertext, iv } = await encryptPayload(key, VERIFIER_PLAINTEXT);
  return {
    salt,
    verifier: JSON.stringify({ ciphertext, iv }),
  };
}

export async function unlockVaultWithPassphrase(
  passphrase: string,
  salt: string,
  verifierJson: string
): Promise<CryptoKey> {
  const parsed = JSON.parse(verifierJson) as { ciphertext: string; iv: string };
  const key = await deriveVaultKey(passphrase, salt);
  const check = await decryptPayload(key, parsed.ciphertext, parsed.iv);
  if (check !== VERIFIER_PLAINTEXT) {
    throw new Error('Invalid vault passphrase.');
  }
  return key;
}

export async function encryptNoteContent(
  key: CryptoKey,
  payload: { title: string; body: string; tags: string[] }
): Promise<{ ciphertext: string; iv: string }> {
  return encryptPayload(key, JSON.stringify(payload));
}

export async function decryptNoteContent(
  key: CryptoKey,
  ciphertext: string,
  iv: string
): Promise<{ title: string; body: string; tags: string[] }> {
  const raw = await decryptPayload(key, ciphertext, iv);
  const parsed = JSON.parse(raw) as { title?: string; body?: string; tags?: string[] };
  return {
    title: typeof parsed.title === 'string' ? parsed.title : 'Untitled Note',
    body: typeof parsed.body === 'string' ? parsed.body : '',
    tags: Array.isArray(parsed.tags) ? parsed.tags : [],
  };
}
