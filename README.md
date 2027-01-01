# KRYPT — Encrypted Offline-First Real-Time Messaging App

**KRYPT** is a full-stack, end-to-end encrypted (E2EE), offline-first **1-to-1 and group messaging application** built around an **InkPop** gradient editorial design system across a **Next.js Web & Mobile-Browser app (`apps/web`)** and **Mobile Native / Expo (`apps/mobile`)**. It pairs an **Express 5 + WebSocket (`ws`) + Prisma 7 + PostgreSQL 16** backend (with **MinIO/S3** encrypted media storage, **Coturn** STUN/TURN, **VAPID Web Push / Expo Push**, and an SSRF-hardened link preview proxy) with browser IndexedDB (`idb`) / native SQLite offline caching and encrypted search.

---

## Table of Contents

- [Monorepo Structure](#monorepo-structure)
- [Tech Stack](#tech-stack)
- [System Architecture](#system-architecture)
- [Ports & Running Services](#ports--running-services)
- [What This Project Needs (Prerequisites & Production Checklist)](#what-this-project-needs-prerequisites--production-checklist)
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
│   ├── web/                     # @my-chat-app/web (Next.js 16 App Router: Web + Mobile Browser UI)
│   │   ├── public/              # Web Service Worker (sw.js), PWA manifest.webmanifest, icons
│   │   ├── src/app/             # App Router routes: Landing (/), /login, /register, /chats, /chats/[id],
│   │   │                        # /discover, /profile, /settings
│   │   ├── src/components/      # InkPop Tailwind UI (AppShell, ConversationsListPane, ChatThreadPane,
│   │   │                        # MessageBubble, QrFriendModal, CallOverlay, FileTransferCard, etc.)
│   │   ├── src/services/        # Pure-Web E2EE, IndexedDB cache + search_tokens (idb), media, audio, WebRTC
│   │   ├── src/store/           # Zustand global store + ordered offline outbox queue
│   │   ├── test/                # Node unit tests for proxy & routing (web.unit.test.mjs)
│   │   ├── server.mjs           # Next.js runtime + same-origin HTTP (/api/*) & WS (/ws) reverse proxy
│   │   └── Dockerfile           # Multi-stage Node 22 container image serving :8081
│   ├── mobile/                  # @my-chat-app/mobile (Expo Router 58 + NativeWind v5: iOS / Android)
│   │   ├── app/                 # File-based routes: Landing (/), Auth (login, register-step-1/2),
│   │   │                        # Tabs (index, discover, profile), chat/[id], settings
│   │   ├── components/          # UI modules (InkButton, InkBadge, CookieBanner, OfflineStatusBanner,
│   │   │                        # ConversationsListPane, ChatThreadPane, MessageBubble, QrFriendModal, etc.)
│   │   ├── constants/           # InkPop tokens (Colors, InkGradients, FontFamilies, Radii, inkShadow)
│   │   ├── db/                  # Drizzle ORM client & SQLite schema (client.ts, schema.ts)
│   │   ├── hooks/               # useAppFonts, useDebounce, useResponsiveLayout
│   │   ├── public/              # Web Service Worker (sw.js) for background Web Push handling
│   │   ├── services/            # api, socket, crypto (X3DH / Double Ratchet / Sender Keys / Safety),
│   │   │                        # links, media, voiceAudio, sqliteCache, offlineStorage, network,
│   │   │                        # notifications, cookies, webrtcCall, webrtcTransfer, iceConfig
│   │   ├── store/               # Zustand global state + offline outbox sync engine (useAppStore.ts)
│   │   └── global.css           # NativeWind v5 + Tailwind v4 theme layer & InkPop design tokens
├── backend/                     # @my-chat-app/backend (Express 5 + ws + Prisma 7 + Postgres)
│   ├── prisma/
│   │   ├── schema.prisma        # PostgreSQL relational schema
│   │   └── migrations/          # 5 versioned SQL migrations (init -> e2ee_media -> push -> x3dh -> groups)
│   ├── src/
│   │   ├── middleware/          # Sliding-window HTTP rate limiter (rateLimit.js)
│   │   ├── routes/              # auth.js, chat.js, keys.js, media.js, notifications.js
│   │   ├── services/            # auth.js, chat.js, groups.js, keys.js, links.js, media.js, otp.js, push.js
│   │   ├── ws/                  # presence.js, websocket.js
│   │   ├── app.js               # Express app factory, CORS, security headers, request logging, probes
│   │   ├── config.js            # Fail-fast env validation, VAPID & ephemeral TURN credential generator
│   │   ├── db.js                # pg Pool + PrismaPg adapter
│   │   ├── logger.js            # Structured JSON logger with phone/secret redaction
│   │   └── seed.js              # Optional demo data seeder
│   ├── test/                    # Unit & DB integration tests (auth, e2ee, groups, hardening, links, prekeys, push)
│   └── server.js                # HTTP + WS bootstrap & graceful shutdown
├── docker-compose.yml           # Postgres 16, MinIO (pgsty/minio + pgsty/mc init), Coturn, server, apps/web client
├── Dockerfile.server            # Backend container image
└── package.json                 # npm workspaces root
```

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Web & Mobile Browser App** | Next.js `16.x` App Router, React `19.3.0`, Tailwind CSS `v4`, Zustand `5.1.1`, `lucide-react`, `idb` (IndexedDB) |
| **Native / Expo Client** | Expo SDK `58.1.5`, Expo Router `58.1.2`, **NativeWind `5.0.0-rc.2`** (`react-native-css` + Tailwind CSS `v4`), `react-native-reanimated` `4.7.1`, Zustand `5.1.1` |
| **Client Offline DB & Search** | `apps/web`: IndexedDB (`idb` with `search_tokens` & ordered outbox). `apps/mobile`: `expo-sqlite` (`wa-sqlite` WASM on web), Drizzle ORM `0.45.4`, SQLite `FTS5` (native) + token index |
| **Client Cryptography** | `@noble/curves` (`X25519` + `Ed25519`), `@noble/ciphers` (`XChaCha20-Poly1305`), `@noble/hashes` (`HKDF-SHA256`, `HMAC-SHA256`, `PBKDF2-SHA256`), `expo-secure-store` |
| **Audio & Media** | `expo-audio` (native recording/playback), Browser `MediaRecorder` + `AudioContext` (`AnalyserNode`), client-side `XChaCha20-Poly1305` blob encryption |
| **QR & Verification** | ISO 18004 QR code generation (`qrcode`) & camera/image scanning (`jsqr`), 60-digit + QR Safety Numbers |
| **Typography & UI** | `Bricolage Grotesque` + `Plus Jakarta Sans`, Stitch InkPop gradient responsive system (Mobile `< 900px` & Desktop `>= 900px`) |
| **Backend Server** | Node.js ESM, Express `5.3.0`, `ws` `8.23.0`, `web-push` `4.0.0`, `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` |
| **Backend Database** | PostgreSQL `16-alpine`, Prisma `7.10.1` (`@prisma/client` + `@prisma/adapter-pg` + `pg`) |
| **Infra & Proxy** | MinIO (`pgsty/minio`), Coturn STUN/TURN (`coturn/coturn`), Next.js `server.mjs` HTTP/WS reverse proxy (`:8081`) |

---

## System Architecture

```mermaid
flowchart LR
  subgraph Client["Clients (apps/web Next.js · apps/mobile Expo/NativeWind)"]
    UI["InkPop Gradient UI<br/>(Mobile Tabs & Desktop 3-Pane Split)"]
    Store["Zustand Store + Outbox Queue<br/>(useAppStore.ts)"]
    Crypto["E2EE Engine<br/>(X3DH + Double Ratchet + Sender Keys)"]
    SQLite["Offline DB & Search<br/>(IndexedDB idb / Expo SQLite + FTS5)"]
    Voice["Voice Engine<br/>(MediaRecorder / expo-audio)"]
    RTC["WebRTC Manager<br/>(Audio/Video Calls & P2P Files)"]
    UI <--> Store
    Store <--> Crypto
    Store <--> SQLite
    UI <--> Voice
    Store <--> RTC
  end

  subgraph Backend["backend/ (Express 5 + ws)"]
    API["REST API (/api/*)<br/>CORS, Rate Limit, Request ID"]
    WS["WebSocket Hub (/ws)<br/>First-frame auth, Presence, Fan-out"]
    Services["Domain Services<br/>(auth, chat, groups, keys, links, media, push)"]
    ORM["Prisma 7 + @prisma/adapter-pg"]
    API --> Services
    WS --> Services
    Services --> ORM
  end

  subgraph Infra["Docker / External Services"]
    PG[("PostgreSQL 16")]
    S3[("MinIO / S3<br/>(krypt-media)")]
    TURN["Coturn STUN/TURN<br/>(port 3478)"]
    PUSH["Web Push / Expo Push<br/>(VAPID & Expo API)"]
  end

  Store -- "HTTPS JSON + Bearer / Cookie" --> API
  Store -- "WSS JSON ({ type: 'auth' })" --> WS
  Store -- "Presigned PUT/GET (Encrypted Blobs)" --> S3
  RTC <-- "ICE / Media / DataChannel" --> TURN
  ORM --> PG
  Services -- "Presigned URLs" --> S3
  Services -- "Background Dispatch" --> PUSH
```

### Key Architectural Flows

1. **Authentication & Sessions**:
   - Phone + 6-digit OTP verification (`otp_challenges` stores HMAC-SHA256 hashed codes with expiration, attempt caps, and resend cooldowns). Supports `dev` OTP (non-production) and `twilio` SMS providers.
   - Issues HMAC-signed session tokens backed by `user_sessions` rows, accepted via both `Authorization: Bearer` headers and `HttpOnly` cookies (`krypt_session`), with per-device labels (`user_agent`) and individual or bulk remote revocation.
2. **End-to-End Encryption (E2EE)**:
   - **1-to-1 Threads (X3DH + Double Ratchet)**: Each device registers an `X25519` identity key, `Ed25519`-signed prekey, and a batch of single-use one-time prekeys (`one_time_pre_keys`). Sessions establish shared secrets via Extended Triple Diffie-Hellman (X3DH) and advance per message via a symmetric/DH Double Ratchet (`v2` envelopes) with out-of-order skipped-key caching and automatic `v1` fallback.
   - **Group Chats (Sender Keys)**: Each group sender maintains an epoch-scoped symmetric chain key (`HMAC-SHA256`) and `Ed25519` signing key (`KRYPT_SK_V1`), distributed once per member session over pairwise E2EE (`group_sender_key_distributions`). Messages encrypt symmetrically in O(1) with `XChaCha20-Poly1305` + Ed25519 signature verification (`senderKeyId`, `senderChainIter`, `senderSignature`). Membership changes automatically increment `sender_key_epoch` and purge removed members' key distributions.
   - **Verification & Backup**: Peer identity keys generate 60-digit + QR **Safety Numbers** (`computeSafetyNumber`) with key-change warnings. Cross-device recovery uses PIN-encrypted private key backups (`key_backups`) derived with `PBKDF2-SHA256` (100,000 iterations).
3. **Offline-First Cache, Outbox & Full-Text Search**:
   - Conversations, messages, contacts, pending requests, and queued mutations persist locally via Drizzle ORM on `expo-sqlite` (`wa-sqlite` WASM on web, native SQLite on iOS/Android, plus `offlineStorage.ts` fallback).
   - Outgoing messages, voice/media attachments, edits, deletes, reactions, read receipts, connection requests, block actions, and profile/settings updates queue automatically in `outbox_queue` when offline (showing `pending` badges) and flush sequentially upon reconnection.
   - Decrypted non-deleted message plaintexts, link preview metadata, and attachment filenames are indexed locally in SQLite (`messages_fts` `FTS5` on native or `message_search_tokens` prefix intersection + `LIKE` fallback on Web `wa-sqlite`) so full-text search stays zero-knowledge and works completely offline.
4. **Encrypted Media, Voice Notes & Safe Link Previews**:
   - Images, documents, and voice notes (`MediaRecorder` on Web / `expo-audio` on Native with 32 normalized waveform peaks and `durationMs` inside E2EE payloads) are encrypted client-side with per-file `XChaCha20-Poly1305` keys and uploaded via presigned S3/MinIO URLs (`POST /api/media/presign-upload`), with a non-production local blob fallback (`PUT/GET /api/media/local`).
   - Optional sender-side **Link Previews** call an SSRF-hardened backend endpoint (`GET /api/links/preview`) on compose, strip remote tracking images, embed `{ url, domain, siteName, title, description }` strictly inside the E2EE payload, auto-linkify HTTP(S) URLs in chat, and confirm before opening external URLs.
5. **WebRTC & Background Push Notifications**:
   - Browser WebRTC 1-to-1 audio/video calls (`CallOverlay`) and P2P DataChannel file transfers (`FileTransferCard`) use WebSocket `rtc:*` signaling and ephemeral Coturn HMAC credentials (`GET /api/webrtc/ice-config`).
   - Service Worker (`public/sw.js`) VAPID **Web Push** and native **Expo Push** dispatch alerts (`notifyNewMessagePush`, `notifyIncomingCallPush`, `notifyConnectionRequestPush`) for backgrounded or offline recipients while respecting `appState` foreground sockets and `message_previews` settings.

---

## Ports & Running Services

| Port | Service / Component | Purpose |
| --- | --- | --- |
| **`8081`** | **Next.js Client (`apps/web`, Docker `krypt-client`)** | Web & Mobile-Browser UI + same-origin `/api/*` & `/ws` reverse proxy (`server.mjs`) |
| **`3001`** | **Next.js Dev Mode (`apps/web`)** | Default port for `npm --workspace=@my-chat-app/web run dev` |
| **`8081` / `8082`** | **Expo Metro (`apps/mobile`)** | React Native dev bundler (`npx expo start --port 8082` when Docker `8081` is active) |
| **`3000`** | **Backend (`backend`, Docker `krypt-server`)** | Express 5 REST API (`/api/*`, `/health`, `/ready`) & WebSocket (`/ws`) |
| **`9000` / `9001`** | **MinIO S3 (`krypt-minio`)** | `9000`: Presigned encrypted media upload/download API; `9001`: Admin Console |
| **`3478`** (TCP/UDP) | **Coturn (`krypt-coturn`)** | STUN/TURN media & WebRTC P2P DataChannel relay |
| **`5432`** | **PostgreSQL 16 (`krypt-postgres`)** | Relational metadata, encrypted envelopes & prekey storage |

---

## What This Project Needs (Prerequisites & Production Checklist)

### Local Development Requirements
- **Node.js `>= 22`** and **npm `>= 10`** (npm workspaces monorepo).
- **Docker Desktop** (for running Postgres 16, MinIO, Coturn, `krypt-server`, and `krypt-client` via `docker compose up -d --build`).
- **Native mobile testing (optional)**: Android Studio / Xcode, or an Expo Dev Client / EAS build (required for full `react-native-reanimated` & native modules if using custom native code).

### Needed for Staging / Production Deployment
1. **TLS / HTTPS Reverse Proxy (Nginx / Caddy / Cloudflare)**:
   - Browsers restrict **Camera QR scanning**, **Voice Recording (`getUserMedia`)**, **WebRTC Audio/Video Calls**, **Service Worker Web Push**, and **File System Access (`showSaveFilePicker`)** to HTTPS origins (besides `localhost`).
2. **OTP Delivery (`OTP_PROVIDER=smtp` or `twilio`)**:
   - Local dev defaults to `OTP_PROVIDER=dev` (`123456`). For real **Email OTP**, set `OTP_PROVIDER=smtp`, `SMTP_USER=your_personal_email@gmail.com`, and `SMTP_PASS=your_app_password` (Nodemailer auto-configures Gmail/Outlook/Yahoo SMTP). Or configure Twilio SMS credentials for phone OTP.
3. **Production Security & Env Config**:
   - Set `NODE_ENV=production`, a random `AUTH_SECRET` (`>= 32` chars), and explicit allowed domains in `CORS_ORIGIN`.
4. **Public S3 & Public Coturn TURN**:
   - Point `S3_PUBLIC_ENDPOINT` to an internet-reachable S3 / MinIO / Cloudflare R2 endpoint, and deploy Coturn with a public IP + TLS certificate (`TURN_URL=turns:...`) for off-LAN WebRTC NAT traversal.
5. **Persistent Push Notification Keys**:
   - Persist `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` (`mailto:...` subject) for browser Web Push, and supply `EXPO_ACCESS_TOKEN` / `FCM_SERVER_KEY` (plus APNs via EAS) for mobile background push notifications.

---

## Completed Features

- **Onboarding, Login & Registration**:
  - 3-slide mobile landing flow and 2-column Desktop landing hero with InkPop gradient styling.
  - Phone + Country Code OTP login (`/(auth)/login`) and 2-step registration (`register-step-1` -> `register-step-2`) with live `@username` availability checking.
- **Conversations, Group Chats & Messaging**:
  - Responsive adaptive shell: Mobile bottom-tab navigation + pushed `/chat/[id]` (`< 900px`) and Desktop persistent sidebar + 3-pane split workspace (`>= 900px`).
  - **1-to-1 & Group Chats**: Multi-member group creation from connected contacts, admin/member roles, title/description editing, add/remove/leave with automatic oldest-member admin promotion, system event pills (`created`, `added`, `renamed`, `left`, `removed`), sender attribution headers, and per-epoch Sender Keys E2EE.
  - Cursor-based pagination (`Load earlier messages`), typing indicators, online/last-seen presence, unread counts, replies (`replyTo`), 15-minute edits (`editedAt`), soft-deletes (`deletedAt`), and multi-emoji reactions (`message_reactions`).
  - **Voice Notes**: In-composer Mic recording (up to 5 min) with live timer, amplitude bars, preview playback/discard, E2EE encrypted upload, inline scrubbable 32-bar waveform player, single-active-clip coordination, and `1x` / `1.5x` / `2x` playback speed.
  - **Offline Search & Safe Link Previews**: Global message search in `ConversationsListPane` (jumping straight to & highlighting the matched bubble), in-thread search stepper inside `ChatThreadPane`, sender-side SSRF-safe E2EE link cards, **Link previews** Settings toggle, and external-link confirmation dialog.
  - E2EE Recovery PIN backup/restore modal and 1-to-1 Safety Number QR + 60-digit verification modal.
- **Discovery, Connections & Safety**:
  - User discovery search (`name`, `@username`, `bio`), **QR Add-Friends system** (scannable ISO 18004 Profile QR codes in `Profile` & `Discover`, live WebRTC camera + QR image scanner via `QrFriendModal`, share/copy deep links `/?connect=@username` & `krypt://connect`), connection request lifecycle, and user block/unblock controls.
- **Profile, Devices & Settings**:
  - Avatar upload/URL + display name/`@username`/bio editing + deterministic QR card (`ProfileQrMatrix`).
  - Multi-device active sessions list with individual and bulk revocation.
  - Synced Light / Dark InkPop theme, read receipts, message previews, link previews, E2EE Recovery PIN management, Web/Expo Push toggle, and cookie consent controls.
- **WebRTC Audio/Video Calls & P2P File Transfers**:
  - 1-to-1 WebRTC audio & video calling with mute, camera toggle, 45s ring timeout, and multi-tab call claiming (`rtc:call-claimed`).
  - 1-to-1 WebRTC DataChannel peer-to-peer file transfers with accept/reject/cancel and live speed/progress telemetry.
- **Background Push Notifications**:
  - Service Worker Web Push (VAPID) + native Expo Push subscription management (`/api/notifications/*`), foreground suppression (`appState`), and privacy-masked notification previews.
- **Backend Hardening & Containerization**:
  - Fail-fast production configuration (`config.js`), `/health` & `/ready` probes, strict CORS, HTTP security headers, sliding-window rate limiters, and multi-container `docker-compose.yml`.

---

## Database Schemas (PostgreSQL & Client SQLite)

### PostgreSQL (`backend/prisma/schema.prisma`)

Versioned migrations live in `backend/prisma/migrations/` (`init`, `e2ee_media_rich_messages`, `push_subscriptions`, `x3dh_prekeys`, `group_chats_sender_keys`):

- `users`: phone, `@username`, profile metadata, synced preferences (`appearance`, `read_receipts`, `message_previews`), `last_seen_at`
- `otp_challenges`: hashed OTP codes, expiry, attempt limits, resend cooldown timestamps
- `user_sessions`: active sessions per device (`device_label`, `user_agent`, `revoked_at`)
- `device_keys`, `one_time_pre_keys`: per-session `X25519` identity keys, `Ed25519`-signed prekeys, and single-use one-time prekeys
- `key_backups`: PIN-encrypted key vaults (`encrypted_private_keys`, `kdf_salt`, `kdf_params`, `version`)
- `blocked_users`, `user_contacts`, `connection_requests`: social graph & blocking state
- `conversations`, `conversation_participants`: direct (`direct_key`) & group (`is_group`, `title`, `description`, `sender_key_epoch`) metadata, participant `role`, `joined_at`, `last_read_at`, `cleared_at`
- `group_sender_key_distributions`: pairwise E2EE-wrapped Sender Keys indexed by `(conversation_id, sender_session_id, recipient_session_id, epoch, key_id)`
- `messages`, `message_reactions`: chat & system messages (`message_type`), E2EE fields (`ciphertext`, `nonce`, `sender_device_id`, `key_envelopes`, `sender_key_id`, `sender_chain_iter`, `sender_signature`), `reply_to_id`, `attachment_meta`, `edited_at`, `deleted_at`, and emoji reactions
- `push_subscriptions`: Web Push / Expo Push device endpoints (`platform`, `provider`, `token`, `subscription_json`)

### Client SQLite (`apps/mobile/db/schema.ts` via Drizzle ORM)

- `cache_meta`: auth token hydration, user profile, settings, sessions, blocked list, and sync timestamp
- `conversations`: cached direct/group chat summaries, unread counts, block flags, cursors, and group `extra_json`
- `messages`: cached messages indexed by `(conversation_id, seq)` with `status` (`pending`/`sending`/`sent`/`delivered`/`read`/`failed`) and `extra_json` (E2EE/attachments/voice waveforms/link previews/reactions/replies)
- `message_search_tokens` / `messages_fts`: local inverted prefix token index (and FTS5 virtual table on native) over decrypted messages
- `discover_contacts`, `connection_requests`: cached contact directory & pending requests
- `outbox_queue`: persistent ordered offline mutation queue (`send_message`, `send_attachment`, `edit_message`, `delete_message`, `toggle_reaction`, `mark_read`, `connection_request`, `block_user`, `unblock_user`, `update_profile`, `update_settings`)

---

## API & WebSocket Reference

### HTTP Endpoints

| Group | Endpoints |
| --- | --- |
| **Probes** | `GET /health`, `GET /ready` |
| **Auth (`/api/auth`)** | `POST /request-otp`, `POST /login`, `POST /register/verify-otp`, `GET /check-username`, `POST /register/complete`, `GET /me`, `PATCH /me`, `POST /logout`, `GET /sessions`, `DELETE /sessions/:id`, `POST /sessions/revoke-others` |
| **E2EE Keys (`/api/keys`)** | `POST /device`, `GET /user/:userId`, `POST /prekeys`, `GET /prekey-bundles/:userId`, `GET /backup`, `PUT /backup` |
| **Push (`/api/notifications`)** | `GET /vapid-public-key`, `POST /subscribe`, `DELETE /subscribe`, `GET /subscriptions` |
| **Media (`/api/media`)** | `POST /presign-upload`, `GET /presign-download`, `PUT /local` (non-prod fallback), `GET /local` (non-prod fallback) |
| **Chat & Social (`/api`)** | `GET /users/discover`, `GET /users/blocked`, `POST /users/:userId/block`, `DELETE /users/:userId/block`, `GET /connections/pending`, `POST /connections/request`, `DELETE /connections/:id`, `POST /connections/:id/respond`, `GET /webrtc/ice-config`, `GET /links/preview`, `GET /conversations`, `POST /conversations/direct`, `POST /conversations/group`, `PATCH /conversations/:id`, `POST /conversations/:id/members`, `PATCH /conversations/:id/members/:userId`, `DELETE /conversations/:id/members/:userId`, `POST /conversations/:id/leave`, `PUT /conversations/:id/sender-keys`, `GET /conversations/:id/sender-keys`, `GET /conversations/:id/messages`, `POST /conversations/:id/messages`, `PATCH /conversations/:id/messages/:msgId`, `DELETE /conversations/:id/messages/:msgId`, `POST /conversations/:id/messages/:msgId/reactions`, `POST /conversations/:id/read`, `DELETE /conversations/:id/messages` |

### WebSocket Protocol (`/ws`)

- **First-frame authentication**: Client connects and must send `{ "type": "auth", "token": "..." }` within `WS_AUTH_TIMEOUT_MS` (default `5000ms`), receiving `{ "type": "authenticated", ... }`.
- **Handled client events**: `auth`, `sendMessage`, `typing`, `markRead`, `appState`, `ping`, `editMessage`, `deleteMessage`, `reactMessage`, `rtc:*` (`rtc:call-invite`, `rtc:call-accept`, `rtc:call-reject`, `rtc:call-hangup`, `rtc:offer`, `rtc:answer`, `rtc:ice`, `rtc:file-offer`, `rtc:file-accept`, `rtc:file-reject`, `rtc:file-cancel`).
- **Emitted server events**: `authenticated`, `message`, `message:edit`, `message:delete`, `message:reaction`, `readReceipt`, `deliveryReceipt`, `typing`, `presence`, `group:updated`, `group:removed`, `group:sender-key`, `connection:request`, `connection:accepted`, `connection:declined`, `pong`, `system`, `error`, `rtc:call-claimed`, `rtc:error`, plus relayed `rtc:*` signals.

---

## Getting Started

### Quick Root Shortcuts (`package.json`)

| Command | Action |
| --- | --- |
| `npm run docker:up` | Build & start all Docker services (`:8081` web, `:3000` backend, Postgres, MinIO, Coturn) |
| `npm run docker:down` | Stop all Docker containers |
| `npm run dev` | Run backend Express + WebSocket dev server (`:3000`) |
| `npm run web:dev` | Run Next.js web & mobile-browser dev server (`:3001`) |
| `npm run mobile:start` | Start Expo React Native / NativeWind bundler |
| `npm run typecheck` | Typecheck both `apps/web` and `apps/mobile` |

### Option 1: Full Stack with Docker Compose

Starts PostgreSQL 16, MinIO (`krypt-media` bucket auto-initialized via `pgsty/mc`), Coturn TURN server, the Node.js backend (`:3000`), and the Next.js Web & Mobile Browser client (`:8081`, proxying `/api/*` and `/ws` via `server.mjs`):

```bash
docker compose up -d --build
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
5. **Run the Next.js Web & Mobile Browser app** (in a second terminal):
   ```bash
   npm --workspace=@my-chat-app/web run dev
   ```
   *(Or `npm --workspace=@my-chat-app/web run build && npm --workspace=@my-chat-app/web start` for `:8081`)*
6. **Run the Expo / NativeWind client** (in another terminal):
   ```bash
   cd apps/mobile
   # Use --port 8082 if Docker krypt-client is already running on :8081
   npx expo start --port 8082   # or --android / --ios / --web
   ```

---

## Environment Variables

Key backend variables (`backend/src/config.js`):

| Variable | Default / Notes |
| --- | --- |
| `NODE_ENV` | `development` (`production` enforces strong secrets, explicit CORS, and non-dev OTP) |
| `HOST` / `PORT` | `0.0.0.0` / `3000` |
| `DATABASE_URL` | `postgresql://krypt:krypt_secret@localhost:5432/krypt` |
| `AUTH_SECRET` | Required >= 32 chars in production |
| `CORS_ORIGIN` | Explicit origin list required in production (e.g. `http://localhost:8081`) |
| `OTP_PROVIDER` | `dev` (non-prod), `smtp` / `email` (Nodemailer personal email SMTP), or `twilio` |
| `SMTP_USER` / `SMTP_PASS` | Personal email & SMTP/App Password (auto-detects Gmail, Outlook, Yahoo hosts) |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_FROM` | Optional custom SMTP host/port/TLS/sender override |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_FROM_NUMBER` | Required when `OTP_PROVIDER=twilio` in production |
| `DEV_OTP_CODE` | `123456` (used when `OTP_PROVIDER=dev`) |
| `SEED_DEMO_DATA` | `false` (`true` seeds demo data on startup) |
| `S3_ENDPOINT` / `S3_PUBLIC_ENDPOINT` | MinIO/S3 endpoint URLs (`S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`) |
| `MEDIA_MAX_BYTES` / `MEDIA_LOCAL_DIR` | `26214400` (25 MB) / `./data/media` |
| `TURN_URL` / `TURN_SECRET` | Ephemeral Coturn HMAC TURN credentials (`TURN_CREDENTIAL_TTL_SECONDS=3600`) |
| `PUSH_ENABLED` / `VAPID_*` | `true`; `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `VAPID_KEY_FILE` (`./data/vapid.json`) |
| `EXPO_ACCESS_TOKEN` / `EXPO_PUSH_URL` / `FCM_SERVER_KEY` | Optional native push relay credentials |

---

## Testing & Verification

```bash
# Backend unit tests (30 unit tests across auth, e2ee_media_rich, groups, hardening,
# links, prekeys, push; plus Postgres integration test when TEST_DATABASE_URL / DATABASE_URL is reachable)
npm test

# Validate Prisma schema
npm --workspace=@my-chat-app/backend exec prisma validate

# Next.js Web & Mobile Browser check, unit tests, and production build
npm --workspace=@my-chat-app/web run typecheck
npm --workspace=@my-chat-app/web test
npm --workspace=@my-chat-app/web run build

# Mobile/NativeWind TypeScript check & Metro CSS/bundle check
npm --workspace=@my-chat-app/mobile run typecheck
cd apps/mobile && npx expo export --platform web --clear
```

---

## Core Features Remaining (Roadmap)

While core 1-to-1 & group E2EE messaging, X3DH + Double Ratchet + Sender Keys, encrypted voice notes, offline search, safe link previews, QR friend connect, background push notifications, offline caching, responsive mobile/desktop UI, media uploads, and browser WebRTC calls are implemented, the following engineering milestones remain on the roadmap:

1. **Horizontal Backend Scaling (Redis Pub/Sub & Distributed Rate Limiting)**:
   - `backend/src/ws/websocket.js`, `presence.js`, and `middleware/rateLimit.js` currently store active sockets, presence state, and rate-limit buckets in single-process memory. Multi-instance deployments will require a Redis Pub/Sub WS fan-out adapter and Redis-backed rate limits.
2. **Native iOS / Android WebRTC Parity**:
   - `webrtcCall.ts` and `webrtcTransfer.ts` currently rely on browser `RTCPeerConnection` (`Platform.OS === "web"`). Native mobile calling and P2P transfers require integrating `react-native-webrtc` (custom dev client / EAS build).
3. **End-to-End Automated UI & Live Browser Tests**:
   - Add Playwright E2E coverage for Auth, E2EE multi-client messaging, offline queue replay, group chats, voice notes, offline search, QR connect, and WebRTC signaling alongside the backend and web unit/integration suites.
