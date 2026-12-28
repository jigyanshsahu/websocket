import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { x25519 } from "@noble/curves/ed25519.js";
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { pbkdf2Async } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { E2eeKeyEnvelope, MessageAttachment } from "../types";

const VAULT_STORAGE_KEY = "krypt_e2ee_vault_v1";

export interface StoredDeviceKey {
  sessionId: string;
  publicKey: string;
  privateKey: string;
  createdAt: string;
}

interface KeyVaultState {
  keysBySessionId: Record<string, StoredDeviceKey>;
}

const memoryVault: KeyVaultState = { keysBySessionId: {} };

function randomBytes(length: number): Uint8Array {
  const buf = new Uint8Array(length);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(buf);
    return buf;
  }
  throw new Error("Secure random generator is unavailable in this environment");
}

const B64_CHARS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function toBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triplet = (a << 16) | (b << 8) | c;
    out += B64_CHARS[(triplet >> 18) & 0x3f];
    out += B64_CHARS[(triplet >> 12) & 0x3f];
    out += i + 1 < bytes.length ? B64_CHARS[(triplet >> 6) & 0x3f] : "=";
    out += i + 2 < bytes.length ? B64_CHARS[triplet & 0x3f] : "=";
  }
  return out;
}

export function fromBase64(b64: string): Uint8Array {
  const clean = b64.replace(/[\r\n\s]/g, "");
  const pad = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  const outLen = Math.floor((clean.length * 3) / 4) - pad;
  const bytes = new Uint8Array(outLen);
  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c1 = B64_CHARS.indexOf(clean[i]);
    const c2 = B64_CHARS.indexOf(clean[i + 1]);
    const c3 = clean[i + 2] === "=" ? 0 : B64_CHARS.indexOf(clean[i + 2]);
    const c4 = clean[i + 3] === "=" ? 0 : B64_CHARS.indexOf(clean[i + 3]);
    const triplet = (c1 << 18) | (c2 << 12) | (c3 << 6) | c4;
    if (p < outLen) bytes[p++] = (triplet >> 16) & 0xff;
    if (p < outLen) bytes[p++] = (triplet >> 8) & 0xff;
    if (p < outLen) bytes[p++] = triplet & 0xff;
  }
  return bytes;
}

function utf8Encode(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function utf8Decode(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

async function readVaultRaw(userId: string): Promise<KeyVaultState> {
  const key = `${VAULT_STORAGE_KEY}_${userId}`;
  try {
    let raw: string | null = null;
    if (Platform.OS === "web" && typeof window !== "undefined" && window.localStorage) {
      raw = window.localStorage.getItem(key);
    } else if (Platform.OS !== "web") {
      raw = await SecureStore.getItemAsync(key);
    }
    if (!raw) return { keysBySessionId: { ...memoryVault.keysBySessionId } };
    const parsed = JSON.parse(raw) as KeyVaultState;
    if (parsed && typeof parsed === "object" && parsed.keysBySessionId) {
      Object.assign(memoryVault.keysBySessionId, parsed.keysBySessionId);
      return parsed;
    }
  } catch {
    // Fall back to in-memory vault
  }
  return { keysBySessionId: { ...memoryVault.keysBySessionId } };
}

async function writeVaultRaw(userId: string, vault: KeyVaultState): Promise<void> {
  Object.assign(memoryVault.keysBySessionId, vault.keysBySessionId);
  const key = `${VAULT_STORAGE_KEY}_${userId}`;
  const serialized = JSON.stringify(vault);
  try {
    if (Platform.OS === "web" && typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(key, serialized);
    } else if (Platform.OS !== "web") {
      await SecureStore.setItemAsync(key, serialized);
    }
  } catch {
    // Memory vault remains populated
  }
}

export async function clearKeyVault(userId?: string): Promise<void> {
  memoryVault.keysBySessionId = {};
  if (!userId) return;
  const key = `${VAULT_STORAGE_KEY}_${userId}`;
  try {
    if (Platform.OS === "web" && typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem(key);
    } else if (Platform.OS !== "web") {
      await SecureStore.deleteItemAsync(key);
    }
  } catch {
    // Ignore
  }
}

export function decodeJwtSessionId(token: string | null | undefined): string | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const json = utf8Decode(fromBase64(padded));
    const payload = JSON.parse(json) as { jti?: string };
    return typeof payload?.jti === "string" ? payload.jti : null;
  } catch {
    return null;
  }
}

export async function ensureLocalDeviceKeypair(
  userId: string,
  sessionId: string
): Promise<StoredDeviceKey> {
  const vault = await readVaultRaw(userId);
  const existing = vault.keysBySessionId[sessionId];
  if (existing && existing.publicKey && existing.privateKey) {
    return existing;
  }

  const privBytes = x25519.utils.randomSecretKey();
  const pubBytes = x25519.getPublicKey(privBytes);
  const created: StoredDeviceKey = {
    sessionId,
    publicKey: toBase64(pubBytes),
    privateKey: toBase64(privBytes),
    createdAt: new Date().toISOString(),
  };
  vault.keysBySessionId[sessionId] = created;
  await writeVaultRaw(userId, vault);
  return created;
}

export async function getAllLocalPrivateKeys(
  userId: string
): Promise<Record<string, StoredDeviceKey>> {
  const vault = await readVaultRaw(userId);
  return vault.keysBySessionId;
}

export async function mergeRestoredKeys(
  userId: string,
  restored: Record<string, StoredDeviceKey>
): Promise<void> {
  const vault = await readVaultRaw(userId);
  vault.keysBySessionId = {
    ...restored,
    ...vault.keysBySessionId,
  };
  await writeVaultRaw(userId, vault);
}

export interface PlaintextEnvelopeContent {
  v: 1;
  text: string;
  attachment?: MessageAttachment;
}

export function encryptMessageForDevices(params: {
  text: string;
  attachment?: MessageAttachment;
  senderDeviceId: string;
  recipientDevices: { sessionId: string; publicKey: string }[];
}): {
  ciphertext: string;
  nonce: string;
  senderDeviceId: string;
  keyEnvelopes: Record<string, E2eeKeyEnvelope>;
} {
  const payload: PlaintextEnvelopeContent = {
    v: 1,
    text: params.text,
    ...(params.attachment ? { attachment: params.attachment } : {}),
  };

  const cek = randomBytes(32);
  const msgNonce = randomBytes(24);
  const cipherBytes = xchacha20poly1305(cek, msgNonce).encrypt(
    utf8Encode(JSON.stringify(payload))
  );

  const keyEnvelopes: Record<string, E2eeKeyEnvelope> = {};
  for (const dev of params.recipientDevices) {
    if (!dev.sessionId || !dev.publicKey || keyEnvelopes[dev.sessionId]) continue;
    try {
      const peerPub = fromBase64(dev.publicKey);
      const ephPriv = x25519.utils.randomSecretKey();
      const ephPub = x25519.getPublicKey(ephPriv);
      const shared = x25519.getSharedSecret(ephPriv, peerPub);
      const wrapKey = sha256(shared);
      const wrapNonce = randomBytes(24);
      const wrappedCek = xchacha20poly1305(wrapKey, wrapNonce).encrypt(cek);
      keyEnvelopes[dev.sessionId] = {
        ephPub: toBase64(ephPub),
        nonce: toBase64(wrapNonce),
        wrappedCek: toBase64(wrappedCek),
      };
    } catch {
      // Skip malformed device key
    }
  }

  return {
    ciphertext: toBase64(cipherBytes),
    nonce: toBase64(msgNonce),
    senderDeviceId: params.senderDeviceId,
    keyEnvelopes,
  };
}

export async function decryptMessageEnvelope(
  userId: string,
  envelope: {
    ciphertext?: string;
    nonce?: string;
    keyEnvelopes?: Record<string, E2eeKeyEnvelope>;
  }
): Promise<
  | { ok: true; content: PlaintextEnvelopeContent }
  | { ok: false; locked: boolean }
> {
  if (!envelope.ciphertext || !envelope.nonce || !envelope.keyEnvelopes) {
    return { ok: false, locked: false };
  }

  const localKeys = await getAllLocalPrivateKeys(userId);
  for (const [sessionId, env] of Object.entries(envelope.keyEnvelopes)) {
    const localKey = localKeys[sessionId];
    if (!localKey || !env?.ephPub || !env?.nonce || !env?.wrappedCek) continue;

    try {
      const shared = x25519.getSharedSecret(
        fromBase64(localKey.privateKey),
        fromBase64(env.ephPub)
      );
      const wrapKey = sha256(shared);
      const cek = xchacha20poly1305(wrapKey, fromBase64(env.nonce)).decrypt(
        fromBase64(env.wrappedCek)
      );
      const plainBytes = xchacha20poly1305(
        cek,
        fromBase64(envelope.nonce)
      ).decrypt(fromBase64(envelope.ciphertext));
      const parsed = JSON.parse(utf8Decode(plainBytes)) as PlaintextEnvelopeContent;
      if (parsed && typeof parsed.text === "string") {
        return { ok: true, content: parsed };
      }
    } catch {
      // Try next matching device envelope
    }
  }

  return { ok: false, locked: true };
}

export function encryptAttachmentBytes(rawBytes: Uint8Array): {
  encryptedBytes: Uint8Array;
  fileKey: string;
  fileNonce: string;
} {
  const fileKeyBytes = randomBytes(32);
  const fileNonceBytes = randomBytes(24);
  const encryptedBytes = xchacha20poly1305(fileKeyBytes, fileNonceBytes).encrypt(
    rawBytes
  );
  return {
    encryptedBytes,
    fileKey: toBase64(fileKeyBytes),
    fileNonce: toBase64(fileNonceBytes),
  };
}

export function decryptAttachmentBytes(
  encryptedBytes: Uint8Array,
  fileKey: string,
  fileNonce: string
): Uint8Array {
  return xchacha20poly1305(
    fromBase64(fileKey),
    fromBase64(fileNonce)
  ).decrypt(encryptedBytes);
}

export async function encryptKeyBackupWithPin(
  userId: string,
  pin: string
): Promise<{
  encryptedPrivateKeys: string;
  kdfSalt: string;
  kdfParams: { alg: string; iterations: number };
  version: number;
}> {
  const vault = await readVaultRaw(userId);
  const salt = randomBytes(16);
  const iterations = 100_000;
  const derivedKey = await pbkdf2Async(sha256, utf8Encode(pin), salt, {
    c: iterations,
    dkLen: 32,
  });
  const nonce = randomBytes(24);
  const plain = utf8Encode(JSON.stringify(vault));
  const cipher = xchacha20poly1305(derivedKey, nonce).encrypt(plain);

  return {
    encryptedPrivateKeys: `${toBase64(nonce)}.${toBase64(cipher)}`,
    kdfSalt: toBase64(salt),
    kdfParams: { alg: "pbkdf2-sha256", iterations },
    version: 1,
  };
}

export async function decryptKeyBackupWithPin(
  userId: string,
  pin: string,
  backup: {
    encryptedPrivateKeys: string;
    kdfSalt: string;
    kdfParams: { iterations?: number };
  }
): Promise<boolean> {
  const parts = backup.encryptedPrivateKeys.split(".");
  if (parts.length !== 2) return false;
  const [nonceB64, cipherB64] = parts;
  const iterations = Number(backup.kdfParams?.iterations) || 100_000;
  const derivedKey = await pbkdf2Async(
    sha256,
    utf8Encode(pin),
    fromBase64(backup.kdfSalt),
    { c: iterations, dkLen: 32 }
  );

  try {
    const plainBytes = xchacha20poly1305(
      derivedKey,
      fromBase64(nonceB64)
    ).decrypt(fromBase64(cipherB64));
    const parsed = JSON.parse(utf8Decode(plainBytes)) as KeyVaultState;
    if (!parsed || typeof parsed !== "object" || !parsed.keysBySessionId) {
      return false;
    }
    await mergeRestoredKeys(userId, parsed.keysBySessionId);
    return true;
  } catch {
    return false;
  }
}
