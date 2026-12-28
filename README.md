# KRYPT — Encrypted Offline-First Real-Time Messaging App

**KRYPT** is a full-stack, end-to-end encrypted (E2EE), offline-first 1-to-1 messaging application with an **InkPop** editorial UI for **Mobile (Expo / React Native)** and **Desktop Web (React Native Web)**. It pairs an **Express 5 + WebSocket (`ws`) + Prisma 7 + PostgreSQL 16** backend (with **MinIO/S3** encrypted media storage and **Coturn** STUN/TURN) with an **Expo SDK 58 + Zustand + Drizzle ORM (`expo-sqlite`)** client.

---

## Table of Contents

- [Monorepo Structure](#monorepo-structure)
- [Tech Stack](#tech-stack)
- [System Architecture](#system-architecture)
- [Completed Features](#completed-features)
- [Database Schemas (PostgreSQL & Client SQLite)](#database-schemas-postgresql--client-sqlite)
- [API & WebSocket Reference](#api--websocket-reference)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Testing & Verification](#testing--verification)
- [Core Features Remaining (Roadmap)](#core-features-remaining-roadmap)

---

## Monorepo Structure

```text
.
├── apps/
│   ├── mobile/                  # @my-chat-app/mobile (Expo Router 58: Mobile + Responsive Desktop Web)
│   │   ├── app/                 # File-based routes: Landing (/), Auth (login, register-step-1/2),
│   │   │                        # Tabs (index, discover, profile), chat/[id], settings
│   │   ├── components/          # UI & layout modules (DesktopSidebar, ConversationsListPane,
│   │   │                        # ChatThreadPane, MessageBubble, ConversationRow, CallOverlay, etc.)
│   │   ├── constants/           # InkPop theme tokens (Colors, FontFamilies, Radii, inkShadow)
│   │   ├── db/                  # Drizzle ORM client & SQLite schema (client.ts, schema.ts)
│   │   ├── hooks/               # useAppFonts, useDebounce, useResponsiveLayout
│   │   ├── services/            # api, socket, crypto (E2EE), media, sqliteCache, offlineStorage,
│   │   │                        # network, notifications, webrtcCall, webrtcTransfer, iceConfig
│   │   └── store/               # Zustand global store + offline outbox queue (useAppStore.ts)
│   └── desktop/                 # @my-chat-app/desktop (placeholder package scaffold)
├── backend/                     # @my-chat-app/backend (Express 5 + ws + Prisma 7 + Postgres)
│   ├── prisma/
│   │   ├── schema.prisma        # PostgreSQL relational schema
│   │   └── migrations/          # Versioned SQL migrations
│   ├── src/
│   │   ├── middleware/          # In-memory sliding-window rateLimit.js
│   │   ├── routes/              # auth.js, chat.js, keys.js, media.js
│   │   ├── services/            # auth.js, chat.js, keys.js, media.js, otp.js
│   │   ├── ws/                  # presence.js, websocket.js
│   │   ├── app.js               # Express app factory, CORS, security headers, logging, probes
│   │   ├── config.js            # Fail-fast env validation & TURN credential generator
│   │   ├── db.js                # pg Pool + PrismaPg adapter
│   │   ├── logger.js            # Structured JSON logger
│   │   └── seed.js              # Optional demo data seeder
│   ├── test/                    # Unit tests & Postgres integration test
│   └── server.js                # HTTP + WS bootstrap & graceful shutdown
├── docker-compose.yml           # Postgres 16, MinIO (+ bucket init), Coturn, server, nginx client
├── Dockerfile.server            # Backend container image
└── package.json                 # npm workspaces root
```

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Client App** | Expo SDK `58.1.5`, Expo Router `58.1.2`, React `19.3.0`, React Native `0.88.2`, React Native Web `0.21.4`, Zustand `5.1.1` |
| **Client Offline DB** | `expo-sqlite` (`wa-sqlite` WASM on web via `metro.config.js`), Drizzle ORM `0.45.4` (`drizzle-orm`) |
| **Client Cryptography** | `@noble/curves` (`X25519`), `@noble/ciphers` (`XChaCha20-Poly1305`), `@noble/hashes` (`PBKDF2-SHA256`), `expo-secure-store` |
| **Typography & UI** | `Bricolage Grotesque` + `Plus Jakarta Sans`, Stitch InkPop responsive system (Mobile `< 900px` & Desktop `>= 900px`) |
| **Backend Server** | Node.js ESM, Express `5.3.0`, `ws` `8.23.0`, `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` |
| **Backend Database** | PostgreSQL `16-alpine`, Prisma `7.10.1` (`@prisma/client` + `@prisma/adapter-pg` + `pg`) |
| **Infra & Media** | MinIO (S3-compatible encrypted blob store), Coturn `4.6-alpine` (STUN/TURN), Nginx static web container |

---

## System Architecture

```mermaid
flowchart LR
  subgraph Client["apps/mobile (Mobile & Desktop Web)"]
    UI["Responsive InkPop UI<br/>(Mobile Tabs & Desktop 3-Pane Split)"]
    Store["Zustand Store + Outbox Queue<br/>(useAppStore.ts)"]
    Crypto["E2EE Engine<br/>(X25519 + XChaCha20-Poly1305 + PBKDF2)"]
    SQLite["Local Cache<br/>(Expo SQLite + Drizzle ORM)"]
    RTC["WebRTC Manager<br/>(Audio/Video Calls & P2P Files)"]
    UI <--> Store
    Store <--> Crypto
    Store <--> SQLite
    Store <--> RTC
  end

  subgraph Backend["backend/ (Express 5 + ws)"]
    API["REST API (/api/*)<br/>CORS, Rate Limit, Request ID"]
    WS["WebSocket Hub (/ws)<br/>First-frame auth, Presence, Relay"]
    Services["Domain Services<br/>(auth, otp, chat, keys, media)"]
    ORM["Prisma 7 + @prisma/adapter-pg"]
    API --> Services
    WS --> Services
    Services --> ORM
  end

  subgraph Infra["Docker / Cloud Infrastructure"]
    PG[("PostgreSQL 16")]
    S3[("MinIO / S3<br/>(krypt-media)")]
    TURN["Coturn STUN/TURN<br/>(port 3478)"]
  end

  Store -- "HTTPS JSON + Bearer / Cookie" --> API
  Store -- "WSS JSON ({ type: 'auth' })" --> WS
  Store -- "Presigned PUT/GET (Encrypted Blobs)" --> S3
  RTC <-- "ICE / Media / DataChannel" --> TURN
  ORM --> PG
  Services -- "Presigned URLs" --> S3
```

### Key Architectural Flows

1. **Authentication & Sessions**:
   - Phone + 6-digit OTP verification (`otp_challenges` stores HMAC-SHA256 hashed codes with expiration, attempt limits, and resend cooldowns). Supports `dev` OTP and `twilio` SMS providers.
   - Issues HMAC-signed session tokens backed by `user_sessions` rows, accepted via both `Authorization: Bearer` headers and `HttpOnly` session cookies (`krypt_session`), with per-device tracking and remote revocation.
2. **End-to-End Encryption (E2EE)**:
   - Each authenticated session registers an `X25519` public key in `device_keys`; private keys stay in the local vault (`expo-secure-store` on native / storage vault on web).
   - Messages generate a random 256-bit Content Encryption Key (CEK), encrypt plaintext + optional attachment metadata (`name`, `mimeType`, `sizeBytes`, `fileKey`, `fileNonce`) using `XChaCha20-Poly1305`, and wrap the CEK for every active device of the recipient and sender (`keyEnvelopes`) using ephemeral X25519 ECDH + HKDF/SHA-256.
   - Cross-device recovery is handled via PIN-encrypted private key backups (`key_backups`) derived with `PBKDF2-SHA256`.
3. **Offline-First Cache & Outbox Synchronization**:
   - Conversations, paginated messages, contacts, pending requests, and queued mutations persist locally via Drizzle ORM on `expo-sqlite` (`wa-sqlite` WASM on web, `SQLite` on native, plus `offlineStorage.ts` fallback).
   - Outgoing messages and actions created offline are appended to `outbox_queue`, rendered immediately with a `pending` state and per-conversation pending counter, and automatically flushed sequentially when connectivity + WebSocket authentication restore.
4. **Encrypted Media Storage & WebRTC**:
   - Files picked via image/document pickers are encrypted client-side with a fresh symmetric key before uploading via presigned S3/MinIO URLs (`POST /api/media/presign-upload`), falling back to `PUT /api/media/local` in non-production environments when `S3_ENDPOINT` is unset.
   - Live audio/video calls and P2P DataChannel file transfers use WebSocket `rtc:*` signaling and time-limited HMAC TURN credentials from `GET /api/webrtc/ice-config`.

---

## Completed Features

- **Onboarding, Login & Registration**:
  - Interactive 3-slide mobile landing flow and 2-column Desktop landing hero with live preview showcase.
  - Phone + Country Code OTP login (`/(auth)/login`) and 2-step registration (`register-step-1` -> `register-step-2` with live `@username` availability check).
- **Conversations & Chat**:
  - Responsive layout: Mobile bottom-tab navigation + pushed `/chat/[id]` route (`< 900px`), switching automatically to a persistent left sidebar + 3-pane split Conversations & Chat workspace (`>= 900px`).
  - Cursor-based message pagination (`Load earlier messages`), live typing indicators, online/last-seen presence, unread counts, and blocked-contact banners.
  - Message replies (`replyTo`), 15-minute message editing (`editedAt`), soft-delete (`deletedAt`), and multi-emoji message reactions (`message_reactions`).
  - Encrypted image & file attachments with client-side encryption/decryption and inline image/document previews.
  - In-chat E2EE key backup / PIN restore banner and modal.
- **Discovery, Connections & Safety**:
  - Contact search by name, `@username`, or bio, plus invite link (`/?connect=@username`) generation.
  - Connection request lifecycle (`none` -> `outgoing_pending` / `incoming_pending` -> `connected`, accept/decline/cancel).
  - User blocking and unblocking (`blocked_users`).
- **Profile, Devices & Settings**:
  - Profile editor (avatar upload/URL, display name, `@username`, bio) and deterministic profile QR matrix.
  - Multi-device active session viewer with individual or bulk ("other devices") session revocation.
  - Privacy & appearance controls: Light / Dark InkPop theme selector synced across devices, read receipts toggle, message previews toggle, E2EE Recovery PIN management, browser notification opt-in (web), and cookie consent preferences.
- **WebRTC Audio/Video Calls & P2P File Transfers**:
  - Browser WebRTC 1-to-1 audio & video calls (`CallOverlay`) with mute, camera toggle, ring timeout (45s), and multi-tab call claiming (`rtc:call-claimed`).
  - Browser WebRTC DataChannel peer-to-peer file transfer (`FileTransferCard`) with accept/reject/cancel and transfer speed telemetry.
- **Offline Mode & Queuing**:
  - Full read access to cached threads, messages, and contacts offline (`OfflineStatusBanner`).
  - Outbox queuing for messages, read receipts, connection requests, profile updates, and settings updates with `pending` / `failed` UI indicators and manual retry.
- **Backend Hardening & Containerization**:
  - Fail-fast production env checks (`config.js`), `/health` & `/ready` endpoints, strict CORS, HTTP security headers, sliding-window rate limiters on OTP/login/username/media/general APIs, and full `docker-compose.yml` stack.

---

## Database Schemas (PostgreSQL & Client SQLite)

### PostgreSQL (`backend/prisma/schema.prisma`)

- `users`: profile, `@username`, preferences (`appearance`, `read_receipts`, `message_previews`), `last_seen_at`
- `otp_challenges`: hashed OTP codes, expiry, attempt counters, resend timestamps
- `user_sessions`: active sessions per device (`device_label`, `user_agent`, `revoked_at`)
- `device_keys`: per-session `X25519` public keys for E2EE fan-out
- `key_backups`: PIN-encrypted private key vault (`encrypted_private_keys`, `kdf_salt`, `kdf_params`, `version`)
- `blocked_users`, `user_contacts`, `connection_requests`: social graph & safety relationships
- `conversations`, `conversation_participants`: direct conversation metadata, `last_read_at`, `cleared_at`
- `messages`, `message_reactions`: E2EE `ciphertext`, `nonce`, `sender_device_id`, `key_envelopes`, `reply_to_id`, `attachment_meta`, `edited_at`, `deleted_at`, and emoji reactions

### Client SQLite (`apps/mobile/db/schema.ts` via Drizzle ORM)

- `cache_meta`: hydration & sync metadata
- `conversations`: cached chat list, unread state, typing/block flags, pagination cursors
- `messages`: cached messages indexed by `(conversation_id, seq)` with `status` (`pending`/`sent`/`failed`) and `extra_json` (E2EE/attachments/reactions/replies)
- `discover_contacts`, `connection_requests`: cached directory & pending connection state
- `outbox_queue`: persistent ordered mutation queue (`send_message`, `mark_read`, `connection_request`, `profile_update`, `settings_update`)

---

## API & WebSocket Reference

### HTTP Endpoints

| Group | Endpoints |
| --- | --- |
| **Probes** | `GET /health`, `GET /ready` |
| **Auth (`/api/auth`)** | `POST /request-otp`, `POST /login`, `POST /register/verify-otp`, `GET /check-username`, `POST /register/complete`, `GET /me`, `PATCH /me`, `POST /logout`, `GET /sessions`, `DELETE /sessions/:id`, `POST /sessions/revoke-others` |
| **E2EE Keys (`/api/keys`)** | `POST /device`, `GET /user/:userId`, `GET /backup`, `PUT /backup` |
| **Media (`/api/media`)** | `POST /presign-upload`, `GET /presign-download`, `PUT /local` (non-prod fallback), `GET /local` (non-prod fallback) |
| **Chat & Social (`/api`)** | `GET /users/discover`, `GET /users/blocked`, `POST /users/:userId/block`, `DELETE /users/:userId/block`, `GET /connections/pending`, `POST /connections/request`, `DELETE /connections/:id`, `POST /connections/:id/respond`, `GET /webrtc/ice-config`, `GET /conversations`, `POST /conversations/direct`, `GET /conversations/:id/messages`, `POST /conversations/:id/messages`, `PATCH /conversations/:id/messages/:msgId`, `DELETE /conversations/:id/messages/:msgId`, `POST /conversations/:id/messages/:msgId/reactions`, `POST /conversations/:id/read`, `DELETE /conversations/:id/messages` |

### WebSocket Protocol (`/ws`)

- **First-frame authentication**: Client connects and must send `{ "type": "auth", "token": "..." }` within `WS_AUTH_TIMEOUT_MS` (default `5000ms`), receiving `{ "type": "authenticated", ... }`.
- **Handled client events**: `auth`, `sendMessage`, `typing`, `markRead`, `ping`, `editMessage`, `deleteMessage`, `reactMessage`, `rtc:*` (`rtc:call-invite`, `rtc:call-accept`, `rtc:call-reject`, `rtc:call-hangup`, `rtc:offer`, `rtc:answer`, `rtc:ice`, `rtc:file-offer`, `rtc:file-accept`, `rtc:file-reject`, `rtc:file-cancel`).
- **Emitted server events**: `authenticated`, `message`, `message:edit`, `message:delete`, `message:reaction`, `readReceipt`, `deliveryReceipt`, `typing`, `presence`, `pong`, `system`, `error`, `rtc:call-claimed`, `rtc:error`, plus relayed `rtc:*` signals.

---

## Getting Started

### Option 1: Full Stack with Docker Compose

Starts PostgreSQL 16, MinIO (+ `krypt-media` bucket setup), Coturn TURN server, the Node.js backend (`:3000`), and the Expo web client (`:8081`):

```bash
docker compose up --build
```

- Web App: `http://localhost:8081`
- Backend API & WS: `http://localhost:3000` (`ws://localhost:3000/ws`)
- MinIO Console: `http://localhost:9001`

### Option 2: Local Development

1. **Install workspace dependencies**:
   ```bash
   npm install
   ```
2. **Start PostgreSQL (and optionally MinIO / Coturn)** or point `DATABASE_URL` to a running Postgres 16 instance:
   ```bash
   docker compose up -d postgres minio minio-init coturn
   ```
3. **Generate Prisma client & apply migrations**:
   ```bash
   npm run prisma:generate
   npm run prisma:migrate:deploy
   ```
   *(Optional)* Seed demo accounts:
   ```bash
   npm run seed
   ```
4. **Run the backend**:
   ```bash
   npm run dev
   ```
5. **Run the Expo client** (in a second terminal):
   ```bash
   cd apps/mobile
   npm run web       # or npm run android / npm run ios
   ```

---

## Environment Variables

Key backend variables (`backend/src/config.js`):

| Variable | Default / Notes |
| --- | --- |
| `NODE_ENV` | `development` (`production` enforces strict secrets, CORS, and non-dev OTP) |
| `HOST` / `PORT` | `0.0.0.0` / `3000` |
| `DATABASE_URL` | `postgresql://krypt:krypt_secret@localhost:5432/krypt` |
| `AUTH_SECRET` | Required >= 32 chars in production |
| `CORS_ORIGIN` | Explicit origin list required in production (e.g. `http://localhost:8081`) |
| `OTP_PROVIDER` | `dev` (non-prod) or `twilio` (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`) |
| `DEV_OTP_CODE` | `123456` (used when `OTP_PROVIDER=dev`) |
| `SEED_DEMO_DATA` | `false` (`true` seeds demo data on startup) |
| `S3_ENDPOINT` / `S3_PUBLIC_ENDPOINT` | MinIO/S3 endpoint URLs (`S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`) |
| `MEDIA_MAX_BYTES` / `MEDIA_LOCAL_DIR` | `26214400` (25 MB) / `./data/media` |
| `TURN_URL` / `TURN_SECRET` | Ephemeral Coturn HMAC TURN credentials (`TURN_CREDENTIAL_TTL_SECONDS=3600`) |

---

## Testing & Verification

```bash
# Backend unit tests (plus Postgres integration test when TEST_DATABASE_URL / DATABASE_URL is set)
npm test

# Validate Prisma schema
npm --workspace=@my-chat-app/backend exec prisma validate

# Mobile/Web TypeScript check
npm --workspace=@my-chat-app/mobile run typecheck

# Static Web export check
cd apps/mobile && npx expo export --platform web
```

---

## Core Features Remaining (Roadmap)

While core 1-to-1 E2EE messaging, offline caching, responsive mobile/desktop UI, media uploads, and browser WebRTC calls are implemented, the following core features are **not yet built** and are next up:

1. **Background Push Notifications (FCM / APNs / Expo Push & Web Push)**:
   - Currently `apps/mobile/services/notifications.ts` only uses the in-tab Browser `Notification` API. Native mobile push tokens, service-worker Web Push subscriptions, and server-side push dispatch for offline/backgrounded recipients are still needed.
2. **Group Chats & Multi-Party E2EE**:
   - Currently conversations are strictly 1-to-1 (`conversations.direct_key`). Group creation, member management/roles, group presence, and multi-party E2EE (e.g. Sender Keys or MLS) remain to be implemented.
3. **Horizontal Backend Scaling (Redis Pub/Sub & Distributed Rate Limiting)**:
   - `backend/src/ws/websocket.js`, `presence.js`, and `middleware/rateLimit.js` currently store active sockets, presence state, and rate-limit buckets in single-process memory. Multi-instance deployments will require a Redis Pub/Sub WS fan-out adapter and Redis-backed rate limits.
4. **Double Ratchet Forward Secrecy & Peer Key Verification (Safety Numbers)**:
   - E2EE currently uses per-device static `X25519` keys with ephemeral sender ECDH + `XChaCha20-Poly1305` per message. Adding a Double Ratchet protocol for forward secrecy / post-compromise security, automated key rotation, and QR/Safety Number peer fingerprint verification is still pending.
5. **Voice Notes & Rich In-Chat Recording**:
   - Text, images, and document attachments are supported, while in-app microphone recording, Opus/AAC encrypted audio upload, and inline waveform playback are not yet implemented.
6. **Offline Full-Text Search (SQLite FTS5) & Safe Link Previews**:
   - Conversation search currently filters in-memory loaded threads. Adding SQLite FTS5 indexing over locally decrypted messages (keeping E2EE intact) and client-generated link preview cards is still missing.
7. **Native iOS / Android WebRTC Parity**:
   - `webrtcCall.ts` and `webrtcTransfer.ts` currently rely on browser `RTCPeerConnection` (`Platform.OS === "web"`). Native mobile calling and P2P transfers require integrating `react-native-webrtc` (custom dev client / EAS build).
8. **Dedicated Desktop Packaging (`apps/desktop`)**:
   - `apps/desktop/package.json` is currently an empty workspace stub. Wrapping the desktop web build in Electron or Tauri (for native tray notifications, deep links, and auto-updates) remains unbuilt.
9. **End-to-End Automated UI & Live Browser Tests**:
   - Add Playwright E2E coverage for Auth, E2EE multi-client messaging, offline queue replay, and WebRTC signaling alongside the backend unit/integration suite.
