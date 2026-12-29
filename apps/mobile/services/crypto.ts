import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { ed25519, x25519 } from "@noble/curves/ed25519.js";
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { hmac } from "@noble/hashes/hmac.js";
import { pbkdf2Async } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";
import {
  E2eeKeyEnvelope,
  LinkPreview,
  MessageAttachment,
  OneTimePreKeyUpload,
  PreKeyBundleInfo,
  SignedPreKeyUpload,
} from "../types";

const VAULT_STORAGE_KEY = "krypt_e2ee_vault_v1";
const RATCHET_STORAGE_KEY = "krypt_e2ee_ratchet_v2";
const SENDER_KEYS_STORAGE_KEY = "krypt_e2ee_sender_keys_v1";
const VERIFIED_PEERS_KEY = "krypt_e2ee_verified_v1";

const SPK_ROTATION_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SKIP = 100;
const MAX_SKIPPED_CACHE = 120;

export interface StoredPreKeySecret {
  keyId: number;
  publicKey: string;
  privateKey: string;
}

export interface StoredSignedPreKey extends StoredPreKeySecret {
  signature: string;
  createdAt: string;
}

export interface StoredDeviceKey {
  sessionId: string;
  publicKey: string;
  privateKey: string;
  signPublicKey?: string;
  signPrivateKey?: string;
  signedPreKey?: StoredSignedPreKey;
  nextSpkId?: number;
  nextOpkId?: number;
  oneTimePreKeys?: Record<number, StoredPreKeySecret>;
  createdAt: string;
}

interface KeyVaultState {
  keysBySessionId: Record<string, StoredDeviceKey>;
}

export interface RatchetSessionState {
  mySessionId: string;
  peerSessionId: string;
  peerIdentityKey: string;
  rk: string;
  dhsPub: string;
  dhsPriv: string;
  dhrPub: string | null;
  cks: string | null;
  ckr: string | null;
  ns: number;
  nr: number;
  pn: number;
  pendingX3dh?: {
    ephPub: string;
    spkId: number;
    opkId?: number;
  };
  skippedKeys: Record<string, string>;
  skippedOrder: string[];
  updatedAt: string;
}

interface RatchetVaultState {
  sessions: Record<string, RatchetSessionState>;
}

export interface VerifiedPeerRecord {
  peerId: string;
  safetyNumber: string;
  fingerprintHash: string;
  devicePublicKeys: string[];
  verifiedAt: string;
}

type VerifiedPeerMap = Record<string, VerifiedPeerRecord>;

export interface SenderKeyRecord {
  conversationId: string;
  senderUserId: string;
  senderSessionId: string;
  epoch: number;
  keyId: number;
  chainKey: string;
  iteration: number;
  signPublicKey: string;
  signPrivateKey?: string;
  skippedMessageKeys: Record<string, string>;
  skippedOrder: string[];
  updatedAt: string;
}

interface SenderKeyVaultState {
  records: Record<string, SenderKeyRecord>;
  myActiveKeys: Record<string, number>;
  distributedSessions: Record<string, string[]>;
}

const memoryVaultByUser: Record<string, KeyVaultState> = {};
const memoryRatchetsByUser: Record<string, RatchetVaultState> = {};
const memorySenderKeysByUser: Record<string, SenderKeyVaultState> = {};
const memoryVerified: Record<string, VerifiedPeerMap> = {};

function randomBytes(length: number): Uint8Array {
  const buf = new Uint8Array(length);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(buf);
    return buf;
  }
  throw new Error("Secure random generator is unavailable in this environment");
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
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

async function readStorageJson<T>(storageKey: string): Promise<T | null> {
  try {
    let raw: string | null = null;
    if (
      Platform.OS === "web" &&
      typeof window !== "undefined" &&
      window.localStorage
    ) {
      raw = window.localStorage.getItem(storageKey);
    } else if (Platform.OS !== "web") {
      raw = await SecureStore.getItemAsync(storageKey);
    }
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function writeStorageJson(storageKey: string, value: unknown): Promise<void> {
  const serialized = JSON.stringify(value);
  try {
    if (
      Platform.OS === "web" &&
      typeof window !== "undefined" &&
      window.localStorage
    ) {
      window.localStorage.setItem(storageKey, serialized);
    } else if (Platform.OS !== "web") {
      await SecureStore.setItemAsync(storageKey, serialized);
    }
  } catch {
    // Ignore secure store quota errors; memory fallback remains populated
  }
}

async function deleteStorageKey(storageKey: string): Promise<void> {
  try {
    if (
      Platform.OS === "web" &&
      typeof window !== "undefined" &&
      window.localStorage
    ) {
      window.localStorage.removeItem(storageKey);
    } else if (Platform.OS !== "web") {
      await SecureStore.deleteItemAsync(storageKey);
    }
  } catch {
    // Ignore
  }
}

async function readVaultRaw(userId: string): Promise<KeyVaultState> {
  if (!memoryVaultByUser[userId]) {
    memoryVaultByUser[userId] = { keysBySessionId: {} };
  }
  const parsed = await readStorageJson<KeyVaultState>(
    `${VAULT_STORAGE_KEY}_${userId}`
  );
  if (parsed && typeof parsed === "object" && parsed.keysBySessionId) {
    Object.assign(memoryVaultByUser[userId].keysBySessionId, parsed.keysBySessionId);
    return memoryVaultByUser[userId];
  }
  return memoryVaultByUser[userId];
}

async function writeVaultRaw(userId: string, vault: KeyVaultState): Promise<void> {
  if (!memoryVaultByUser[userId]) {
    memoryVaultByUser[userId] = { keysBySessionId: {} };
  }
  Object.assign(memoryVaultByUser[userId].keysBySessionId, vault.keysBySessionId);
  await writeStorageJson(`${VAULT_STORAGE_KEY}_${userId}`, vault);
}

async function readRatchetVault(userId: string): Promise<RatchetVaultState> {
  if (!memoryRatchetsByUser[userId]) {
    memoryRatchetsByUser[userId] = { sessions: {} };
  }
  const parsed = await readStorageJson<RatchetVaultState>(
    `${RATCHET_STORAGE_KEY}_${userId}`
  );
  if (parsed && typeof parsed === "object" && parsed.sessions) {
    Object.assign(memoryRatchetsByUser[userId].sessions, parsed.sessions);
    return memoryRatchetsByUser[userId];
  }
  return memoryRatchetsByUser[userId];
}

async function writeRatchetVault(
  userId: string,
  vault: RatchetVaultState
): Promise<void> {
  if (!memoryRatchetsByUser[userId]) {
    memoryRatchetsByUser[userId] = { sessions: {} };
  }
  Object.assign(memoryRatchetsByUser[userId].sessions, vault.sessions);
  await writeStorageJson(`${RATCHET_STORAGE_KEY}_${userId}`, vault);
}

export async function clearKeyVault(userId?: string): Promise<void> {
  if (userId) {
    delete memoryVaultByUser[userId];
    delete memoryRatchetsByUser[userId];
    delete memoryVerified[userId];
    await Promise.all([
      deleteStorageKey(`${VAULT_STORAGE_KEY}_${userId}`),
      deleteStorageKey(`${RATCHET_STORAGE_KEY}_${userId}`),
      deleteStorageKey(`${VERIFIED_PEERS_KEY}_${userId}`),
    ]);
  } else {
    Object.keys(memoryVaultByUser).forEach((k) => delete memoryVaultByUser[k]);
    Object.keys(memoryRatchetsByUser).forEach((k) => delete memoryRatchetsByUser[k]);
  }
}

export function decodeJwtSessionId(
  token: string | null | undefined
): string | null {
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

function createSignedPreKey(
  signPrivateKeyB64: string,
  keyId: number
): StoredSignedPreKey {
  const privBytes = x25519.utils.randomSecretKey();
  const pubBytes = x25519.getPublicKey(privBytes);
  const sigBytes = ed25519.sign(pubBytes, fromBase64(signPrivateKeyB64));
  return {
    keyId,
    publicKey: toBase64(pubBytes),
    privateKey: toBase64(privBytes),
    signature: toBase64(sigBytes),
    createdAt: new Date().toISOString(),
  };
}

function generateOneTimePreKeysInternal(
  existing: Record<number, StoredPreKeySecret>,
  startId: number,
  count: number
): {
  nextOpkId: number;
  updatedMap: Record<number, StoredPreKeySecret>;
  uploads: OneTimePreKeyUpload[];
} {
  const updatedMap: Record<number, StoredPreKeySecret> = { ...existing };
  const uploads: OneTimePreKeyUpload[] = [];
  let keyId = startId;
  for (let i = 0; i < count; i += 1) {
    const priv = x25519.utils.randomSecretKey();
    const pub = x25519.getPublicKey(priv);
    const pubB64 = toBase64(pub);
    updatedMap[keyId] = {
      keyId,
      publicKey: pubB64,
      privateKey: toBase64(priv),
    };
    uploads.push({ keyId, publicKey: pubB64 });
    keyId += 1;
  }
  return { nextOpkId: keyId, updatedMap, uploads };
}

export async function ensureLocalDeviceKeypair(
  userId: string,
  sessionId: string
): Promise<StoredDeviceKey> {
  const vault = await readVaultRaw(userId);
  let record = vault.keysBySessionId[sessionId];
  let mutated = false;

  if (!record || !record.publicKey || !record.privateKey) {
    const privBytes = x25519.utils.randomSecretKey();
    const pubBytes = x25519.getPublicKey(privBytes);
    record = {
      sessionId,
      publicKey: toBase64(pubBytes),
      privateKey: toBase64(privBytes),
      createdAt: new Date().toISOString(),
    };
    mutated = true;
  }

  if (!record.signPublicKey || !record.signPrivateKey) {
    const signPriv = ed25519.utils.randomSecretKey();
    const signPub = ed25519.getPublicKey(signPriv);
    record.signPrivateKey = toBase64(signPriv);
    record.signPublicKey = toBase64(signPub);
    mutated = true;
  }

  const spkExpired =
    !record.signedPreKey ||
    Date.now() - new Date(record.signedPreKey.createdAt).getTime() >
      SPK_ROTATION_MS;
  if (spkExpired) {
    const nextSpkId = record.nextSpkId ?? 1;
    record.signedPreKey = createSignedPreKey(record.signPrivateKey, nextSpkId);
    record.nextSpkId = nextSpkId + 1;
    mutated = true;
  }

  if (
    !record.oneTimePreKeys ||
    Object.keys(record.oneTimePreKeys).length === 0
  ) {
    const batch = generateOneTimePreKeysInternal(
      record.oneTimePreKeys || {},
      record.nextOpkId ?? 1,
      25
    );
    record.oneTimePreKeys = batch.updatedMap;
    record.nextOpkId = batch.nextOpkId;
    mutated = true;
  }

  if (mutated) {
    vault.keysBySessionId[sessionId] = record;
    await writeVaultRaw(userId, vault);
  }
  return record;
}

export async function generateAdditionalOneTimePreKeys(
  userId: string,
  sessionId: string,
  count = 20
): Promise<OneTimePreKeyUpload[]> {
  const vault = await readVaultRaw(userId);
  const record = vault.keysBySessionId[sessionId];
  if (!record) return [];

  const batch = generateOneTimePreKeysInternal(
    record.oneTimePreKeys || {},
    record.nextOpkId ?? 1,
    count
  );
  record.oneTimePreKeys = batch.updatedMap;
  record.nextOpkId = batch.nextOpkId;
  vault.keysBySessionId[sessionId] = record;
  await writeVaultRaw(userId, vault);
  return batch.uploads;
}

export async function rotateLocalSignedPreKey(
  userId: string,
  sessionId: string
): Promise<SignedPreKeyUpload | null> {
  const record = await ensureLocalDeviceKeypair(userId, sessionId);
  if (!record.signPrivateKey) return null;
  const vault = await readVaultRaw(userId);
  const current = vault.keysBySessionId[sessionId];
  const nextId = current.nextSpkId ?? (current.signedPreKey?.keyId || 0) + 1;
  const spk = createSignedPreKey(record.signPrivateKey, nextId);
  current.signedPreKey = spk;
  current.nextSpkId = nextId + 1;
  vault.keysBySessionId[sessionId] = current;
  await writeVaultRaw(userId, vault);
  return {
    keyId: spk.keyId,
    publicKey: spk.publicKey,
    signature: spk.signature,
  };
}

export function getDevicePreKeyUploadPayload(record: StoredDeviceKey): {
  identitySignKey?: string;
  signedPreKey?: SignedPreKeyUpload;
  oneTimePreKeys: OneTimePreKeyUpload[];
} {
  return {
    identitySignKey: record.signPublicKey,
    signedPreKey: record.signedPreKey
      ? {
          keyId: record.signedPreKey.keyId,
          publicKey: record.signedPreKey.publicKey,
          signature: record.signedPreKey.signature,
        }
      : undefined,
    oneTimePreKeys: Object.values(record.oneTimePreKeys || {}).map((k) => ({
      keyId: k.keyId,
      publicKey: k.publicKey,
    })),
  };
}

export function verifySignedPreKey(
  identitySignKeyB64: string,
  signedPreKeyPubB64: string,
  signatureB64: string
): boolean {
  try {
    return ed25519.verify(
      fromBase64(signatureB64),
      fromBase64(signedPreKeyPubB64),
      fromBase64(identitySignKeyB64)
    );
  } catch {
    return false;
  }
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

// ---------- Double Ratchet & X3DH Core ----------

function kdfRoot(
  rkBytes: Uint8Array,
  dhBytes: Uint8Array
): { nextRk: Uint8Array; nextCk: Uint8Array } {
  const derived = hkdf(sha256, dhBytes, rkBytes, utf8Encode("KRYPT_DR_RK_V2"), 64);
  return {
    nextRk: derived.slice(0, 32),
    nextCk: derived.slice(32, 64),
  };
}

function kdfChain(ckBytes: Uint8Array): { nextCk: Uint8Array; mk: Uint8Array } {
  const mk = hmac(sha256, ckBytes, new Uint8Array([0x01]));
  const nextCk = hmac(sha256, ckBytes, new Uint8Array([0x02]));
  return { nextCk, mk };
}

function deriveX3dhInitiatorSecret(params: {
  myIdentityPriv: Uint8Array;
  ephPriv: Uint8Array;
  peerIdentityPub: Uint8Array;
  peerSignedPreKeyPub: Uint8Array;
  peerOneTimePreKeyPub?: Uint8Array;
}): Uint8Array {
  const prefix = new Uint8Array(32).fill(0xff);
  const dh1 = x25519.getSharedSecret(params.myIdentityPriv, params.peerSignedPreKeyPub);
  const dh2 = x25519.getSharedSecret(params.ephPriv, params.peerIdentityPub);
  const dh3 = x25519.getSharedSecret(params.ephPriv, params.peerSignedPreKeyPub);
  const ikm = params.peerOneTimePreKeyPub
    ? concatBytes(
        prefix,
        dh1,
        dh2,
        dh3,
        x25519.getSharedSecret(params.ephPriv, params.peerOneTimePreKeyPub)
      )
    : concatBytes(prefix, dh1, dh2, dh3);
  return hkdf(sha256, ikm, new Uint8Array(32), utf8Encode("KRYPT_X3DH_V2"), 32);
}

function deriveX3dhResponderSecret(params: {
  myIdentityPriv: Uint8Array;
  mySignedPreKeyPriv: Uint8Array;
  myOneTimePreKeyPriv?: Uint8Array;
  peerIdentityPub: Uint8Array;
  peerEphPub: Uint8Array;
}): Uint8Array {
  const prefix = new Uint8Array(32).fill(0xff);
  const dh1 = x25519.getSharedSecret(params.mySignedPreKeyPriv, params.peerIdentityPub);
  const dh2 = x25519.getSharedSecret(params.myIdentityPriv, params.peerEphPub);
  const dh3 = x25519.getSharedSecret(params.mySignedPreKeyPriv, params.peerEphPub);
  const ikm = params.myOneTimePreKeyPriv
    ? concatBytes(
        prefix,
        dh1,
        dh2,
        dh3,
        x25519.getSharedSecret(params.myOneTimePreKeyPriv, params.peerEphPub)
      )
    : concatBytes(prefix, dh1, dh2, dh3);
  return hkdf(sha256, ikm, new Uint8Array(32), utf8Encode("KRYPT_X3DH_V2"), 32);
}

function ratchetSessionKey(mySessionId: string, peerSessionId: string): string {
  return `${mySessionId}::${peerSessionId}`;
}

function storeSkippedKey(
  state: RatchetSessionState,
  dhPub: string,
  n: number,
  mk: Uint8Array
): void {
  const id = `${dhPub}:${n}`;
  if (state.skippedKeys[id]) return;
  state.skippedKeys[id] = toBase64(mk);
  state.skippedOrder.push(id);
  while (state.skippedOrder.length > MAX_SKIPPED_CACHE) {
    const oldest = state.skippedOrder.shift();
    if (oldest) delete state.skippedKeys[oldest];
  }
}

function skipMessageKeys(state: RatchetSessionState, until: number): void {
  if (!state.ckr || !state.dhrPub) return;
  if (until - state.nr > MAX_SKIP) {
    throw new Error("Exceeded maximum skipped Double Ratchet message keys");
  }
  let ckr = fromBase64(state.ckr);
  while (state.nr < until) {
    const step = kdfChain(ckr);
    storeSkippedKey(state, state.dhrPub, state.nr, step.mk);
    ckr = step.nextCk;
    state.nr += 1;
  }
  state.ckr = toBase64(ckr);
}

function dhRatchetStep(state: RatchetSessionState, remoteDhPubB64: string): void {
  state.pn = state.ns;
  state.ns = 0;
  state.nr = 0;
  state.dhrPub = remoteDhPubB64;

  const dhRecv = x25519.getSharedSecret(
    fromBase64(state.dhsPriv),
    fromBase64(remoteDhPubB64)
  );
  const rkRecv = kdfRoot(fromBase64(state.rk), dhRecv);
  state.rk = toBase64(rkRecv.nextRk);
  state.ckr = toBase64(rkRecv.nextCk);

  const nextDhsPriv = x25519.utils.randomSecretKey();
  const nextDhsPub = x25519.getPublicKey(nextDhsPriv);
  state.dhsPriv = toBase64(nextDhsPriv);
  state.dhsPub = toBase64(nextDhsPub);

  const dhSend = x25519.getSharedSecret(nextDhsPriv, fromBase64(remoteDhPubB64));
  const rkSend = kdfRoot(rkRecv.nextRk, dhSend);
  state.rk = toBase64(rkSend.nextRk);
  state.cks = toBase64(rkSend.nextCk);
}

function ratchetAad(dhPub: string, pn: number, n: number): Uint8Array {
  return utf8Encode(`KRYPT_DR_V2|${dhPub}|${pn}|${n}`);
}

function initAliceRatchet(params: {
  mySessionId: string;
  myIdentityKey: StoredDeviceKey;
  bundle: PreKeyBundleInfo;
}): RatchetSessionState | null {
  const { bundle, myIdentityKey } = params;
  if (
    !bundle.identitySignKey ||
    !bundle.signedPreKey ||
    !verifySignedPreKey(
      bundle.identitySignKey,
      bundle.signedPreKey.publicKey,
      bundle.signedPreKey.signature
    )
  ) {
    return null;
  }

  const ephPriv = x25519.utils.randomSecretKey();
  const ephPub = x25519.getPublicKey(ephPriv);
  const sk = deriveX3dhInitiatorSecret({
    myIdentityPriv: fromBase64(myIdentityKey.privateKey),
    ephPriv,
    peerIdentityPub: fromBase64(bundle.identityKey),
    peerSignedPreKeyPub: fromBase64(bundle.signedPreKey.publicKey),
    peerOneTimePreKeyPub: bundle.oneTimePreKey
      ? fromBase64(bundle.oneTimePreKey.publicKey)
      : undefined,
  });

  const dhsPriv = x25519.utils.randomSecretKey();
  const dhsPub = x25519.getPublicKey(dhsPriv);
  const dhOut = x25519.getSharedSecret(
    dhsPriv,
    fromBase64(bundle.signedPreKey.publicKey)
  );
  const rkRes = kdfRoot(sk, dhOut);

  return {
    mySessionId: params.mySessionId,
    peerSessionId: bundle.sessionId,
    peerIdentityKey: bundle.identityKey,
    rk: toBase64(rkRes.nextRk),
    dhsPub: toBase64(dhsPub),
    dhsPriv: toBase64(dhsPriv),
    dhrPub: bundle.signedPreKey.publicKey,
    cks: toBase64(rkRes.nextCk),
    ckr: null,
    ns: 0,
    nr: 0,
    pn: 0,
    pendingX3dh: {
      ephPub: toBase64(ephPub),
      spkId: bundle.signedPreKey.keyId,
      ...(bundle.oneTimePreKey ? { opkId: bundle.oneTimePreKey.keyId } : {}),
    },
    skippedKeys: {},
    skippedOrder: [],
    updatedAt: new Date().toISOString(),
  };
}

function ratchetEncryptCek(
  state: RatchetSessionState,
  myIdentityPub: string,
  cek: Uint8Array
): E2eeKeyEnvelope {
  if (!state.cks) {
    throw new Error("Send chain not initialized");
  }
  const step = kdfChain(fromBase64(state.cks));
  state.cks = toBase64(step.nextCk);
  const n = state.ns;
  const pn = state.pn;
  const dhPub = state.dhsPub;
  state.ns += 1;
  state.updatedAt = new Date().toISOString();

  const nonce = randomBytes(24);
  const aad = ratchetAad(dhPub, pn, n);
  const wrappedCek = xchacha20poly1305(step.mk, nonce, aad).encrypt(cek);

  return {
    v: 2,
    ephPub: state.pendingX3dh?.ephPub || dhPub,
    ...(state.pendingX3dh
      ? {
          senderIdentityKey: myIdentityPub,
          spkId: state.pendingX3dh.spkId,
          ...(state.pendingX3dh.opkId !== undefined
            ? { opkId: state.pendingX3dh.opkId }
            : {}),
        }
      : {}),
    dhPub,
    pn,
    n,
    nonce: toBase64(nonce),
    wrappedCek: toBase64(wrappedCek),
  };
}

function ratchetDecryptCek(
  state: RatchetSessionState,
  env: E2eeKeyEnvelope
): Uint8Array | null {
  const dhPub = env.dhPub || env.ephPub;
  const pn = env.pn ?? 0;
  const n = env.n ?? 0;
  if (!dhPub || !env.nonce || !env.wrappedCek) return null;

  const aad = ratchetAad(dhPub, pn, n);
  const skippedId = `${dhPub}:${n}`;
  if (state.skippedKeys[skippedId]) {
    const mkBytes = fromBase64(state.skippedKeys[skippedId]);
    delete state.skippedKeys[skippedId];
    state.skippedOrder = state.skippedOrder.filter((k) => k !== skippedId);
    state.updatedAt = new Date().toISOString();
    return xchacha20poly1305(mkBytes, fromBase64(env.nonce), aad).decrypt(
      fromBase64(env.wrappedCek)
    );
  }

  if (dhPub !== state.dhrPub) {
    skipMessageKeys(state, pn);
    dhRatchetStep(state, dhPub);
    // Peer has responded with a new ratchet key; no longer need X3DH preamble
    delete state.pendingX3dh;
  }

  skipMessageKeys(state, n);
  if (!state.ckr) return null;

  const step = kdfChain(fromBase64(state.ckr));
  state.ckr = toBase64(step.nextCk);
  state.nr += 1;
  state.updatedAt = new Date().toISOString();

  // mk is strictly ephemeral and never persisted after decryption
  return xchacha20poly1305(step.mk, fromBase64(env.nonce), aad).decrypt(
    fromBase64(env.wrappedCek)
  );
}

export interface PlaintextEnvelopeContent {
  v: 1 | 2;
  text: string;
  attachment?: MessageAttachment;
  linkPreview?: LinkPreview;
}

export async function encryptMessageWithRatchetForDevices(params: {
  myUserId: string;
  mySessionId: string;
  text: string;
  attachment?: MessageAttachment;
  linkPreview?: LinkPreview;
  recipientBundles: PreKeyBundleInfo[];
  fallbackDevices?: { sessionId: string; publicKey: string }[];
}): Promise<{
  ciphertext: string;
  nonce: string;
  senderDeviceId: string;
  keyEnvelopes: Record<string, E2eeKeyEnvelope>;
}> {
  const myKey = await ensureLocalDeviceKeypair(params.myUserId, params.mySessionId);
  const ratchetVault = await readRatchetVault(params.myUserId);
  let ratchetsMutated = false;

  const payload: PlaintextEnvelopeContent = {
    v: 2,
    text: params.text,
    ...(params.attachment ? { attachment: params.attachment } : {}),
    ...(params.linkPreview ? { linkPreview: params.linkPreview } : {}),
  };

  const cek = randomBytes(32);
  const msgNonce = randomBytes(24);
  const cipherBytes = xchacha20poly1305(cek, msgNonce).encrypt(
    utf8Encode(JSON.stringify(payload))
  );

  const keyEnvelopes: Record<string, E2eeKeyEnvelope> = {};

  // Always wrap self-current-device with v1 so local sender history stays recoverable with identity key
  const wrapV1 = (sessionId: string, pubKeyB64: string) => {
    try {
      const peerPub = fromBase64(pubKeyB64);
      const ephPriv = x25519.utils.randomSecretKey();
      const ephPub = x25519.getPublicKey(ephPriv);
      const shared = x25519.getSharedSecret(ephPriv, peerPub);
      const wrapKey = sha256(shared);
      const wrapNonce = randomBytes(24);
      const wrappedCek = xchacha20poly1305(wrapKey, wrapNonce).encrypt(cek);
      keyEnvelopes[sessionId] = {
        v: 1,
        ephPub: toBase64(ephPub),
        nonce: toBase64(wrapNonce),
        wrappedCek: toBase64(wrappedCek),
      };
    } catch {
      // Skip malformed key
    }
  };

  wrapV1(params.mySessionId, myKey.publicKey);

  for (const bundle of params.recipientBundles) {
    if (!bundle.sessionId || bundle.sessionId === params.mySessionId) continue;
    if (keyEnvelopes[bundle.sessionId]) continue;

    const rKey = ratchetSessionKey(params.mySessionId, bundle.sessionId);
    let session: RatchetSessionState | undefined = ratchetVault.sessions[rKey];

    // Re-init session if peer rotated their identity key
    if (session && session.peerIdentityKey !== bundle.identityKey) {
      delete ratchetVault.sessions[rKey];
      session = undefined;
    }

    if (!session && bundle.signedPreKey && bundle.identitySignKey) {
      const created = initAliceRatchet({
        mySessionId: params.mySessionId,
        myIdentityKey: myKey,
        bundle,
      });
      if (created) {
        session = created;
      }
    }

    if (session && session.cks) {
      try {
        keyEnvelopes[bundle.sessionId] = ratchetEncryptCek(
          session,
          myKey.publicKey,
          cek
        );
        ratchetVault.sessions[rKey] = session;
        ratchetsMutated = true;
        continue;
      } catch {
        // Fall through to v1 if ratchet encryption failed
      }
    }

    if (bundle.identityKey) {
      wrapV1(bundle.sessionId, bundle.identityKey);
    }
  }

  for (const dev of params.fallbackDevices || []) {
    if (!dev.sessionId || !dev.publicKey || keyEnvelopes[dev.sessionId]) continue;
    wrapV1(dev.sessionId, dev.publicKey);
  }

  if (ratchetsMutated) {
    await writeRatchetVault(params.myUserId, ratchetVault);
  }

  return {
    ciphertext: toBase64(cipherBytes),
    nonce: toBase64(msgNonce),
    senderDeviceId: params.mySessionId,
    keyEnvelopes,
  };
}

export function encryptMessageForDevices(params: {
  text: string;
  attachment?: MessageAttachment;
  linkPreview?: LinkPreview;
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
    ...(params.linkPreview ? { linkPreview: params.linkPreview } : {}),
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
        v: 1,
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
    senderDeviceId?: string;
    keyEnvelopes?: Record<string, E2eeKeyEnvelope>;
  }
): Promise<
  | { ok: true; content: PlaintextEnvelopeContent }
  | { ok: false; locked: boolean }
> {
  if (!envelope.ciphertext || !envelope.nonce || !envelope.keyEnvelopes) {
    return { ok: false, locked: false };
  }

  const vault = await readVaultRaw(userId);
  const localKeys = vault.keysBySessionId;
  let ratchetVault: RatchetVaultState | null = null;
  let ratchetsMutated = false;
  let keyVaultMutated = false;

  for (const [sessionId, env] of Object.entries(envelope.keyEnvelopes)) {
    const localKey = localKeys[sessionId];
    if (!localKey || !env?.nonce || !env?.wrappedCek) continue;

    // v2 X3DH + Double Ratchet path
    if (env.v === 2 && envelope.senderDeviceId) {
      try {
        if (!ratchetVault) {
          ratchetVault = await readRatchetVault(userId);
        }
        const rKey = ratchetSessionKey(sessionId, envelope.senderDeviceId);
        let session = ratchetVault.sessions[rKey];

        // If message carries X3DH preamble and we don't have this ratchet session (or peer rotated identity key)
        if (
          env.senderIdentityKey &&
          env.spkId !== undefined &&
          (!session ||
            (session.peerIdentityKey !== env.senderIdentityKey && !session.ckr))
        ) {
          const spkMatch =
            localKey.signedPreKey?.keyId === env.spkId
              ? localKey.signedPreKey
              : undefined;
          if (spkMatch) {
            const opkMatch =
              env.opkId !== undefined
                ? localKey.oneTimePreKeys?.[env.opkId]
                : undefined;

            const sk = deriveX3dhResponderSecret({
              myIdentityPriv: fromBase64(localKey.privateKey),
              mySignedPreKeyPriv: fromBase64(spkMatch.privateKey),
              myOneTimePreKeyPriv: opkMatch
                ? fromBase64(opkMatch.privateKey)
                : undefined,
              peerIdentityPub: fromBase64(env.senderIdentityKey),
              peerEphPub: fromBase64(env.ephPub),
            });

            session = {
              mySessionId: sessionId,
              peerSessionId: envelope.senderDeviceId,
              peerIdentityKey: env.senderIdentityKey,
              rk: toBase64(sk),
              dhsPub: spkMatch.publicKey,
              dhsPriv: spkMatch.privateKey,
              dhrPub: null,
              cks: null,
              ckr: null,
              ns: 0,
              nr: 0,
              pn: 0,
              skippedKeys: {},
              skippedOrder: [],
              updatedAt: new Date().toISOString(),
            };

            // Strictly delete consumed One-Time PreKey private secret
            if (opkMatch && localKey.oneTimePreKeys) {
              delete localKey.oneTimePreKeys[opkMatch.keyId];
              keyVaultMutated = true;
            }
          }
        }

        if (session) {
          // Work on a clone until decryption succeeds so invalid frames don't corrupt ratchet state
          const cloned: RatchetSessionState = JSON.parse(JSON.stringify(session));
          const cek = ratchetDecryptCek(cloned, env);
          if (cek) {
            const plainBytes = xchacha20poly1305(
              cek,
              fromBase64(envelope.nonce)
            ).decrypt(fromBase64(envelope.ciphertext));
            const parsed = JSON.parse(
              utf8Decode(plainBytes)
            ) as PlaintextEnvelopeContent;
            if (parsed && typeof parsed.text === "string") {
              ratchetVault.sessions[rKey] = cloned;
              ratchetsMutated = true;
              if (ratchetsMutated) {
                await writeRatchetVault(userId, ratchetVault);
              }
              if (keyVaultMutated) {
                vault.keysBySessionId[sessionId] = localKey;
                await writeVaultRaw(userId, vault);
              }
              return { ok: true, content: parsed };
            }
          }
        }
      } catch {
        // Fall through to try next envelope / v1
      }
      continue;
    }

    // v1 static X25519 envelope path
    if (!env.ephPub) continue;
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
      const parsed = JSON.parse(
        utf8Decode(plainBytes)
      ) as PlaintextEnvelopeContent;
      if (parsed && typeof parsed.text === "string") {
        return { ok: true, content: parsed };
      }
    } catch {
      // Try next matching device envelope
    }
  }

  return { ok: false, locked: true };
}

// ---------- Safety Numbers & Key-Change Verification ----------

export function computeSafetyNumber(params: {
  myUserId: string;
  myDeviceKeys: string[];
  peerUserId: string;
  peerDeviceKeys: string[];
}): {
  safetyNumber: string;
  blocks: string[];
  fingerprintHash: string;
  qrPayload: string;
  peerSortedKeys: string[];
} {
  const mySorted = [...new Set(params.myDeviceKeys.filter(Boolean))].sort();
  const peerSorted = [...new Set(params.peerDeviceKeys.filter(Boolean))].sort();

  const pairA = `${params.myUserId}:${mySorted.join(",")}`;
  const pairB = `${params.peerUserId}:${peerSorted.join(",")}`;
  const ordered = pairA < pairB ? `${pairA}|${pairB}` : `${pairB}|${pairA}`;

  const baseBytes = utf8Encode(`KRYPT_SAFETY_V1|${ordered}`);
  let digest = sha256(baseBytes);
  for (let i = 0; i < 519; i += 1) {
    digest = sha256(concatBytes(digest, baseBytes));
  }
  const digest2 = sha256(concatBytes(digest, new Uint8Array([0x01])));
  const combined = concatBytes(digest, digest2); // 64 bytes -> 12x 5-digit blocks
  const view = new DataView(
    combined.buffer,
    combined.byteOffset,
    combined.byteLength
  );

  const blocks: string[] = [];
  for (let i = 0; i < 12; i += 1) {
    const val = view.getUint32(i * 4, false) % 100_000;
    blocks.push(String(val).padStart(5, "0"));
  }

  const safetyNumber = blocks.join("");
  const fingerprintHash = toBase64(digest).slice(0, 24);
  return {
    safetyNumber,
    blocks,
    fingerprintHash,
    qrPayload: `krypt://verify?v=1&fp=${safetyNumber}`,
    peerSortedKeys: peerSorted,
  };
}

export async function getVerifiedPeerRecord(
  userId: string,
  peerId: string
): Promise<VerifiedPeerRecord | null> {
  if (!userId || !peerId) return null;
  if (!memoryVerified[userId]) {
    memoryVerified[userId] =
      (await readStorageJson<VerifiedPeerMap>(`${VERIFIED_PEERS_KEY}_${userId}`)) ||
      {};
  }
  return memoryVerified[userId][peerId] || null;
}

export async function markPeerSafetyNumberVerified(params: {
  userId: string;
  peerId: string;
  safetyNumber: string;
  fingerprintHash: string;
  devicePublicKeys: string[];
}): Promise<VerifiedPeerRecord> {
  if (!memoryVerified[params.userId]) {
    memoryVerified[params.userId] =
      (await readStorageJson<VerifiedPeerMap>(
        `${VERIFIED_PEERS_KEY}_${params.userId}`
      )) || {};
  }
  const record: VerifiedPeerRecord = {
    peerId: params.peerId,
    safetyNumber: params.safetyNumber,
    fingerprintHash: params.fingerprintHash,
    devicePublicKeys: [...new Set(params.devicePublicKeys)].sort(),
    verifiedAt: new Date().toISOString(),
  };
  memoryVerified[params.userId][params.peerId] = record;
  await writeStorageJson(
    `${VERIFIED_PEERS_KEY}_${params.userId}`,
    memoryVerified[params.userId]
  );
  return record;
}

export async function clearPeerVerification(
  userId: string,
  peerId: string
): Promise<void> {
  if (!memoryVerified[userId]) {
    memoryVerified[userId] =
      (await readStorageJson<VerifiedPeerMap>(`${VERIFIED_PEERS_KEY}_${userId}`)) ||
      {};
  }
  delete memoryVerified[userId][peerId];
  await writeStorageJson(
    `${VERIFIED_PEERS_KEY}_${userId}`,
    memoryVerified[userId]
  );
}

// ---------- Attachments & PIN Backup ----------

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

// ---------- Group E2EE: Sender Keys ----------

function senderKeyRecordMapKey(
  conversationId: string,
  senderSessionId: string,
  epoch: number,
  keyId: number
): string {
  return `${conversationId}::${senderSessionId}::${epoch}::${keyId}`;
}

function senderKeyActiveMapKey(
  conversationId: string,
  senderSessionId: string,
  epoch: number
): string {
  return `${conversationId}::${senderSessionId}::${epoch}`;
}

async function readSenderKeyVault(userId: string): Promise<SenderKeyVaultState> {
  if (!userId) {
    return { records: {}, myActiveKeys: {}, distributedSessions: {} };
  }
  if (!memorySenderKeysByUser[userId]) {
    const parsed = await readStorageJson<SenderKeyVaultState>(
      `${SENDER_KEYS_STORAGE_KEY}_${userId}`
    );
    memorySenderKeysByUser[userId] = {
      records: parsed?.records || {},
      myActiveKeys: parsed?.myActiveKeys || {},
      distributedSessions: parsed?.distributedSessions || {},
    };
  }
  return memorySenderKeysByUser[userId];
}

async function writeSenderKeyVault(
  userId: string,
  state: SenderKeyVaultState
): Promise<void> {
  if (!userId) return;
  memorySenderKeysByUser[userId] = state;
  await writeStorageJson(`${SENDER_KEYS_STORAGE_KEY}_${userId}`, state);
}

function deriveSenderChainStep(chainKeyBytes: Uint8Array): {
  messageKey: Uint8Array;
  nextChainKey: Uint8Array;
} {
  const messageKey = hmac(sha256, chainKeyBytes, new Uint8Array([0x01]));
  const nextChainKey = hmac(sha256, chainKeyBytes, new Uint8Array([0x02]));
  return { messageKey, nextChainKey };
}

function senderKeySigInput(
  nonceBytes: Uint8Array,
  cipherBytes: Uint8Array
): Uint8Array {
  return concatBytes(utf8Encode("KRYPT_SK_V1|"), nonceBytes, cipherBytes);
}

export async function createOrGetMyGroupSenderKey(params: {
  userId: string;
  conversationId: string;
  senderSessionId: string;
  epoch: number;
}): Promise<{ record: SenderKeyRecord; distributedSessionIds: string[] }> {
  const vault = await readSenderKeyVault(params.userId);
  const activeKey = senderKeyActiveMapKey(
    params.conversationId,
    params.senderSessionId,
    params.epoch
  );
  const existingKeyId = vault.myActiveKeys[activeKey];
  if (existingKeyId !== undefined) {
    const recKey = senderKeyRecordMapKey(
      params.conversationId,
      params.senderSessionId,
      params.epoch,
      existingKeyId
    );
    const existing = vault.records[recKey];
    if (existing && existing.signPrivateKey) {
      return {
        record: existing,
        distributedSessionIds: vault.distributedSessions[recKey] || [],
      };
    }
  }

  const randBuf = new Uint32Array(1);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(randBuf);
  }
  const keyId = (randBuf[0] & 0x3fffffff) || 1;
  const chainKey = randomBytes(32);
  const signPriv = ed25519.utils.randomSecretKey();
  const signPub = ed25519.getPublicKey(signPriv);

  const record: SenderKeyRecord = {
    conversationId: params.conversationId,
    senderUserId: params.userId,
    senderSessionId: params.senderSessionId,
    epoch: params.epoch,
    keyId,
    chainKey: toBase64(chainKey),
    iteration: 0,
    signPublicKey: toBase64(signPub),
    signPrivateKey: toBase64(signPriv),
    skippedMessageKeys: {},
    skippedOrder: [],
    updatedAt: new Date().toISOString(),
  };

  const recKey = senderKeyRecordMapKey(
    params.conversationId,
    params.senderSessionId,
    params.epoch,
    keyId
  );
  vault.myActiveKeys[activeKey] = keyId;
  vault.records[recKey] = record;
  vault.distributedSessions[recKey] = vault.distributedSessions[recKey] || [];
  await writeSenderKeyVault(params.userId, vault);

  return { record, distributedSessionIds: [] };
}

export async function getMissingSenderKeyRecipientSessions(params: {
  userId: string;
  conversationId: string;
  senderSessionId: string;
  epoch: number;
  keyId: number;
  targetSessionIds: string[];
}): Promise<string[]> {
  const vault = await readSenderKeyVault(params.userId);
  const recKey = senderKeyRecordMapKey(
    params.conversationId,
    params.senderSessionId,
    params.epoch,
    params.keyId
  );
  const sent = new Set(vault.distributedSessions[recKey] || []);
  return params.targetSessionIds.filter((sid) => sid && !sent.has(sid));
}

export async function markSenderKeyDistributedToSessions(params: {
  userId: string;
  conversationId: string;
  senderSessionId: string;
  epoch: number;
  keyId: number;
  recipientSessionIds: string[];
}): Promise<void> {
  const vault = await readSenderKeyVault(params.userId);
  const recKey = senderKeyRecordMapKey(
    params.conversationId,
    params.senderSessionId,
    params.epoch,
    params.keyId
  );
  const merged = new Set([
    ...(vault.distributedSessions[recKey] || []),
    ...params.recipientSessionIds,
  ]);
  vault.distributedSessions[recKey] = Array.from(merged);
  await writeSenderKeyVault(params.userId, vault);
}

export async function encryptSenderKeyDistributionsForRecipients(params: {
  userId: string;
  senderSessionId: string;
  record: SenderKeyRecord;
  recipientTargets: Array<{
    userId: string;
    bundles: PreKeyBundleInfo[];
    fallbackDevices?: Array<{ sessionId: string; publicKey: string }>;
  }>;
}): Promise<
  Array<{
    recipientUserId: string;
    recipientSessionId: string;
    envelope: Record<string, unknown>;
  }>
> {
  const payloadText = JSON.stringify({
    kind: "sender-key-v1",
    conversationId: params.record.conversationId,
    senderUserId: params.record.senderUserId,
    senderSessionId: params.record.senderSessionId,
    epoch: params.record.epoch,
    keyId: params.record.keyId,
    iteration: params.record.iteration,
    chainKey: params.record.chainKey,
    signPublicKey: params.record.signPublicKey,
  });

  const out: Array<{
    recipientUserId: string;
    recipientSessionId: string;
    envelope: Record<string, unknown>;
  }> = [];

  for (const target of params.recipientTargets) {
    if (!target.userId) continue;
    let encrypted: {
      ciphertext: string;
      nonce: string;
      senderDeviceId: string;
      keyEnvelopes: Record<string, E2eeKeyEnvelope>;
    } | null = null;

    if (target.bundles.length > 0) {
      encrypted = await encryptMessageWithRatchetForDevices({
        myUserId: params.userId,
        mySessionId: params.senderSessionId,
        recipientBundles: target.bundles,
        fallbackDevices: target.fallbackDevices,
        text: payloadText,
      });
    } else if (target.fallbackDevices && target.fallbackDevices.length > 0) {
      encrypted = await encryptMessageForDevices({
        senderDeviceId: params.senderSessionId,
        recipientDevices: target.fallbackDevices,
        text: payloadText,
      });
    }

    if (!encrypted) continue;
    for (const [recipientSessionId, keyEnvelope] of Object.entries(
      encrypted.keyEnvelopes
    )) {
      out.push({
        recipientUserId: target.userId,
        recipientSessionId,
        envelope: {
          ciphertext: encrypted.ciphertext,
          nonce: encrypted.nonce,
          senderDeviceId: encrypted.senderDeviceId,
          keyEnvelope,
        },
      });
    }
  }

  return out;
}

export async function decryptAndImportSenderKeyDistributions(
  userId: string,
  mySessionId: string,
  distributions: Array<{
    conversationId: string;
    senderUserId: string;
    senderSessionId: string;
    recipientSessionId: string;
    epoch: number;
    keyId: number;
    envelope: Record<string, unknown>;
  }>
): Promise<number> {
  if (!userId || !mySessionId || distributions.length === 0) return 0;
  const vault = await readSenderKeyVault(userId);
  let imported = 0;

  for (const dist of distributions) {
    if (!dist || !dist.envelope || typeof dist.envelope !== "object") continue;
    const env = dist.envelope as {
      ciphertext?: string;
      nonce?: string;
      senderDeviceId?: string;
      keyEnvelope?: E2eeKeyEnvelope;
    };
    if (!env.ciphertext || !env.nonce || !env.keyEnvelope) continue;

    const recKey = senderKeyRecordMapKey(
      dist.conversationId,
      dist.senderSessionId,
      dist.epoch,
      dist.keyId
    );
    if (vault.records[recKey]) {
      continue;
    }

    const dec = await decryptMessageEnvelope(userId, {
      ciphertext: env.ciphertext,
      nonce: env.nonce,
      senderDeviceId: env.senderDeviceId || dist.senderSessionId,
      keyEnvelopes: {
        [dist.recipientSessionId || mySessionId]: env.keyEnvelope,
      },
    });
    if (!dec.ok) continue;

    try {
      const parsed = JSON.parse(dec.content.text) as {
        kind?: string;
        conversationId?: string;
        senderUserId?: string;
        senderSessionId?: string;
        epoch?: number;
        keyId?: number;
        iteration?: number;
        chainKey?: string;
        signPublicKey?: string;
      };
      if (
        parsed.kind !== "sender-key-v1" ||
        !parsed.chainKey ||
        !parsed.signPublicKey
      ) {
        continue;
      }

      vault.records[recKey] = {
        conversationId: parsed.conversationId || dist.conversationId,
        senderUserId: parsed.senderUserId || dist.senderUserId,
        senderSessionId: parsed.senderSessionId || dist.senderSessionId,
        epoch: Number(parsed.epoch ?? dist.epoch),
        keyId: Number(parsed.keyId ?? dist.keyId),
        chainKey: parsed.chainKey,
        iteration: Number(parsed.iteration ?? 0),
        signPublicKey: parsed.signPublicKey,
        skippedMessageKeys: {},
        skippedOrder: [],
        updatedAt: new Date().toISOString(),
      };
      imported += 1;
    } catch {
      // Ignore malformed distribution JSON
    }
  }

  if (imported > 0) {
    await writeSenderKeyVault(userId, vault);
  }
  return imported;
}

export async function encryptGroupMessageWithSenderKey(params: {
  userId: string;
  conversationId: string;
  senderSessionId: string;
  epoch: number;
  text: string;
  replyToId?: string;
  attachment?: MessageAttachment;
  linkPreview?: LinkPreview;
}): Promise<{
  ciphertext: string;
  nonce: string;
  senderDeviceId: string;
  senderKeyId: number;
  senderChainIter: number;
  senderSignature: string;
}> {
  const { record } = await createOrGetMyGroupSenderKey({
    userId: params.userId,
    conversationId: params.conversationId,
    senderSessionId: params.senderSessionId,
    epoch: params.epoch,
  });
  if (!record.signPrivateKey) {
    throw new Error("Missing local Sender Key signing secret");
  }

  const vault = await readSenderKeyVault(params.userId);
  const recKey = senderKeyRecordMapKey(
    params.conversationId,
    params.senderSessionId,
    params.epoch,
    record.keyId
  );

  const iter = record.iteration;
  const { messageKey, nextChainKey } = deriveSenderChainStep(
    fromBase64(record.chainKey)
  );
  record.chainKey = toBase64(nextChainKey);
  record.iteration = iter + 1;
  record.updatedAt = new Date().toISOString();
  vault.records[recKey] = record;
  await writeSenderKeyVault(params.userId, vault);

  const payload: PlaintextEnvelopeContent = {
    v: 1,
    text: params.text,
    ...(params.attachment ? { attachment: params.attachment } : {}),
    ...(params.linkPreview ? { linkPreview: params.linkPreview } : {}),
  };

  const msgNonce = randomBytes(24);
  const cipherBytes = xchacha20poly1305(messageKey, msgNonce).encrypt(
    utf8Encode(JSON.stringify(payload))
  );
  const sigBytes = ed25519.sign(
    senderKeySigInput(msgNonce, cipherBytes),
    fromBase64(record.signPrivateKey)
  );

  return {
    ciphertext: toBase64(cipherBytes),
    nonce: toBase64(msgNonce),
    senderDeviceId: params.senderSessionId,
    senderKeyId: record.keyId,
    senderChainIter: iter,
    senderSignature: toBase64(sigBytes),
  };
}

export async function decryptGroupMessageWithSenderKey(
  userId: string,
  conversationId: string,
  msg: {
    ciphertext?: string;
    nonce?: string;
    senderDeviceId?: string;
    senderKeyId?: number;
    senderChainIter?: number;
    senderSignature?: string;
  }
): Promise<
  | { ok: true; content: PlaintextEnvelopeContent }
  | { ok: false; locked: boolean }
> {
  if (
    !msg.ciphertext ||
    !msg.nonce ||
    !msg.senderDeviceId ||
    msg.senderKeyId === undefined ||
    msg.senderChainIter === undefined ||
    !msg.senderSignature
  ) {
    return { ok: false, locked: false };
  }

  const vault = await readSenderKeyVault(userId);
  const matchingEntries = Object.entries(vault.records).filter(
    ([, r]) =>
      r.conversationId === conversationId &&
      r.senderSessionId === msg.senderDeviceId &&
      r.keyId === msg.senderKeyId
  );
  if (matchingEntries.length === 0) {
    return { ok: false, locked: true };
  }

  const [recKey, origRecord] = matchingEntries.sort(
    (a, b) => b[1].epoch - a[1].epoch
  )[0];

  const cipherBytes = fromBase64(msg.ciphertext);
  const nonceBytes = fromBase64(msg.nonce);
  const sigBytes = fromBase64(msg.senderSignature);

  let validSig = false;
  try {
    validSig = ed25519.verify(
      sigBytes,
      senderKeySigInput(nonceBytes, cipherBytes),
      fromBase64(origRecord.signPublicKey)
    );
  } catch {
    validSig = false;
  }
  if (!validSig) {
    return { ok: false, locked: true };
  }

  const record: SenderKeyRecord = JSON.parse(JSON.stringify(origRecord));
  const targetIter = msg.senderChainIter;
  let messageKeyBytes: Uint8Array | null = null;

  const skippedB64 = record.skippedMessageKeys[String(targetIter)];
  if (skippedB64) {
    messageKeyBytes = fromBase64(skippedB64);
    delete record.skippedMessageKeys[String(targetIter)];
    record.skippedOrder = record.skippedOrder.filter(
      (k) => k !== String(targetIter)
    );
  } else if (targetIter >= record.iteration) {
    if (targetIter - record.iteration > MAX_SKIP) {
      return { ok: false, locked: true };
    }
    let ck = fromBase64(record.chainKey);
    while (record.iteration < targetIter) {
      const step = deriveSenderChainStep(ck);
      const skipKey = String(record.iteration);
      record.skippedMessageKeys[skipKey] = toBase64(step.messageKey);
      record.skippedOrder.push(skipKey);
      while (record.skippedOrder.length > MAX_SKIPPED_CACHE) {
        const oldest = record.skippedOrder.shift();
        if (oldest) delete record.skippedMessageKeys[oldest];
      }
      ck = step.nextChainKey;
      record.iteration += 1;
    }
    const targetStep = deriveSenderChainStep(ck);
    messageKeyBytes = targetStep.messageKey;
    record.chainKey = toBase64(targetStep.nextChainKey);
    record.iteration += 1;
  }

  if (!messageKeyBytes) {
    return { ok: false, locked: true };
  }

  try {
    const plainBytes = xchacha20poly1305(messageKeyBytes, nonceBytes).decrypt(
      cipherBytes
    );
    const parsed = JSON.parse(
      utf8Decode(plainBytes)
    ) as PlaintextEnvelopeContent;
    if (!parsed || typeof parsed.text !== "string") {
      return { ok: false, locked: true };
    }
    record.updatedAt = new Date().toISOString();
    vault.records[recKey] = record;
    await writeSenderKeyVault(userId, vault);
    return { ok: true, content: parsed };
  } catch {
    return { ok: false, locked: true };
  }
}
